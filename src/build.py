import re, json, sys, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

markup = open(os.path.join(ROOT,'src','markup.html')).read()
comp = open(os.path.join(ROOT,'src','comp.js')).read()
topo = open(os.path.join(ROOT,'data','brasil-municipios.topojson')).read()
topo = json.dumps(json.loads(topo), separators=(',', ':'), ensure_ascii=False)
assert '</script' not in topo.lower()

lines = markup.split('\n')
starts = [0]
for l in lines: starts.append(starts[-1] + len(l) + 1)
def off(line1): return starts[line1 - 1]          # offset of start of 1-based line

def balanced_end(text, start, tag):
    pat = re.compile(r'<' + tag + r'(?=[\s>])|</' + tag + r'>')
    depth = 0
    for mm in pat.finditer(text, start):
        if mm.group(0).startswith('</'):
            depth -= 1
            if depth == 0: return mm.end()
        else:
            depth += 1
    raise Exception('unbalanced ' + tag)

def tagname_at(text, i):
    return re.match(r'<([a-z\-]+)', text[i:]).group(1)

# nome, linha inicial, modo (None = balanceado | ('to_line', n) | ('then_balanced', linha2))
R = [
 ('summary', 25, None), ('ranking', 50, None), ('loading', 73, None), ('err', 78, None),
 ('results', 91, None), ('hint', 111, None), ('zoomlabel', 116, None), ('tip', 122, None),
 ('legend', 158, None), ('panel', 171, ('to_line', 247)), ('ad1', 250, None), ('ad2', 261, None),
 ('levels', 273, None), ('form', 324, ('then_balanced', 353)), ('faq', 372, None),
]
regions = {}
text = markup
for name, ln, mode in sorted(R, key=lambda r: -r[1]):
    a = off(ln)
    # pular espaços do início da linha
    a += len(text[a:]) - len(text[a:].lstrip())
    if mode is None:
        b = balanced_end(text, a, tagname_at(text, a))
    elif mode[0] == 'to_line':
        b = off(mode[1] + 1) - 1
    else:
        a2 = off(mode[1]); a2 += len(text[a2:]) - len(text[a2:].lstrip())
        b = balanced_end(text, a2, tagname_at(text, a2))
    regions[name] = text[a:b]
    text = text[:a] + '<div data-region="' + name + '" style="display: contents"></div>' + text[b:]
shell = text

# ---------- compilador de template ----------
def pre(t):
    t = re.sub(r'\s+hint-[a-z\-]+="[^"]*"', '', t)
    t = re.sub(r'\s+ref="\{\{[^}]*\}\}"', '', t)
    evmap = {'Click': 'click', 'Change': 'input', 'KeyDown': 'keydown'}
    t = re.sub(r'\s+on(Click|Change|KeyDown)="\{\{\s*([^}]+?)\s*\}\}"',
               lambda m: ' data-a="{{@ev:' + evmap[m.group(1)] + ':' + m.group(2) + '}}"', t)
    return t

def compile_tpl(t):
    t = pre(t)
    tok = re.compile(r'(<sc-for\b[^>]*>|</sc-for>|<sc-if\b[^>]*>|</sc-if>|\{\{[^}]*\}\})')
    scope = []
    code = ['let o="";']
    def expr(path):
        path = path.strip()
        if path in ('true', 'false'): return path
        if path == '$index': return '$index'
        parts = path.split('.')
        head = parts[0]
        base = head if head in scope else 'vals?.' + head
        return base + ''.join('?.' + p for p in parts[1:])
    for piece in tok.split(t):
        if not piece: continue
        if piece.startswith('<sc-for'):
            lst = re.search(r'list="\{\{\s*([^}]+?)\s*\}\}"', piece).group(1)
            var = re.search(r'\bas="([^"]+)"', piece).group(1)
            code.append('(' + expr(lst) + '||[]).forEach((' + var + ',$index)=>{')
            scope.append(var)
        elif piece == '</sc-for>':
            code.append('});'); scope.pop()
        elif piece.startswith('<sc-if'):
            v = re.search(r'value="\{\{\s*([^}]+?)\s*\}\}"', piece).group(1)
            code.append('if(' + expr(v) + '){')
        elif piece == '</sc-if>':
            code.append('}')
        elif piece.startswith('{{'):
            inner = piece[2:-2].strip()
            if inner.startswith('@ev:'):
                _, ev, path = inner.split(':', 2)
                code.append('o+=esc(A(' + json.dumps(ev) + ',' + expr(path) + '));')
            else:
                code.append('o+=esc(' + expr(inner) + ');')
        else:
            code.append('o+=' + json.dumps(piece, ensure_ascii=False) + ';')
    code.append('return o;')
    return 'function(vals,A,esc){' + ''.join(code) + '}'

# casca: campo de busca é ligado à mão
shell = shell.replace(' onChange="{{onQ}}"', '').replace(' onKeyDown="{{onKey}}"', '').replace(' value="{{q}}"', '')

T = 'const T={' + ','.join(json.dumps(n) + ':' + compile_tpl(h) for n, h in regions.items()) + '};'
SHELL = 'const SHELL=' + compile_tpl(shell) + ';'

# ---------- ajustes no componente ----------
c = comp
c = c.replace("""    fetch(this.GEO_URL)
      .then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })""",
"""    Promise.resolve()
      .then(() => JSON.parse(document.getElementById('geo').textContent))""")
assert 'getElementById' in c
c = c.replace("hasTip: false, tipCity: false, tipUF: false, isCity: true, isUF: false,", "hasTip: false, tipCity: false, tipUF: false, isCity: false, isUF: false,")

runtime = r'''
class DCLogic {
  constructor(props) { this.props = props || {}; }
  setState(o) {
    if (!this.state) this.state = {};
    Object.assign(this.state, o);
    Object.keys(o).forEach((k) => pending.add(k));
    if (!queued) { queued = true; Promise.resolve().then(flush); }
  }
}
const ALL = ['summary','ranking','loading','err','results','hint','zoomlabel','tip','legend','panel','ad1','ad2','levels','form','faq'];
const KEYMAP = {
  hover: ['tip'], zoomLabel: ['zoomlabel','hint','tip'], zoomed: ['zoomlabel','hint','tip'],
  focus: ['ranking','panel','form'], cityId: ['panel','form'], lvOn: ['legend'], q: ['results'], searchOpen: ['results'],
  channel: ['form'], phone: ['form'], tried: ['form'], submitted: ['form'], faq: ['faq']
};
const pending = new Set(); let queued = false;
const acts = {}; let actN = 0; const regionActs = {}; const regionEls = {};
const esc = (v) => (v == null ? '' : String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'));
const mkA = (name) => (ev, fn) => { const id = 'a' + (++actN); acts[id] = { ev: ev, fn: fn }; (regionActs[name] = regionActs[name] || []).push(id); return id; };
let comp = null, qInput = null;

function renderRegion(name, vals) {
  const el = regionEls[name];
  if (!el) return;
  (regionActs[name] || []).forEach((id) => { delete acts[id]; });
  regionActs[name] = [];
  const ae = document.activeElement;
  const keep = ae && ae.id && el.contains(ae) ? { id: ae.id, s: ae.selectionStart, e: ae.selectionEnd } : null;
  el.innerHTML = T[name](vals, mkA(name), esc);
  if (keep) {
    const n = document.getElementById(keep.id);
    if (n) { n.focus(); try { n.setSelectionRange(keep.s, keep.e); } catch (err) { /* ignore */ } }
  }
}

function flush() {
  queued = false;
  const keys = Array.from(pending); pending.clear();
  const set = new Set();
  keys.forEach((k) => (KEYMAP[k] || ALL).forEach((r) => set.add(r)));
  if (!set.size) return;
  const vals = comp.renderVals();
  set.forEach((r) => renderRegion(r, vals));
  if (comp.canvas) comp.canvas.style.touchAction = vals.touchAction;
  if (qInput && qInput.value !== comp.state.q) qInput.value = comp.state.q;
}

function boot() {
  comp = new Component({ accent: '#FFFFFF', showAds: true });
  const vals0 = comp.renderVals();
  document.getElementById('app').innerHTML = SHELL(vals0, mkA('shell'), esc);
  document.querySelectorAll('[data-region]').forEach((el) => { regionEls[el.getAttribute('data-region')] = el; });
  ALL.forEach((r) => renderRegion(r, vals0));
  document.addEventListener('click', (e) => {
    const t = e.target.closest && e.target.closest('[data-a]');
    if (!t) return;
    const a = acts[t.getAttribute('data-a')];
    if (a && a.ev === 'click') a.fn(e);
  });
  document.addEventListener('input', (e) => {
    const t = e.target.closest && e.target.closest('[data-a]');
    if (!t) return;
    const a = acts[t.getAttribute('data-a')];
    if (a && a.ev === 'input') a.fn(e);
  });
  qInput = document.getElementById('busca');
  if (qInput) {
    qInput.addEventListener('input', (e) => comp.setState({ q: e.target.value, searchOpen: true }));
    qInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') comp.renderVals().onKey(e); });
  }
  comp.componentDidMount();
}
'''

html = '''<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Alerta de Chuva, avisos do INMET no mapa do Brasil</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&family=Public+Sans:wght@400;500;600;700;800&display=swap">
<style>
body{margin:0;background:#FFFFFF;font-family:'Public Sans',system-ui,sans-serif}
*{box-sizing:border-box}
a{color:#000000}a:hover{color:#404040}
button:focus-visible,a:focus-visible,input:focus-visible{outline:3px solid #7FB0FF;outline-offset:3px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.dash{display:grid;grid-template-columns:340px minmax(0,1fr) 360px;gap:16px;align-items:start}
@media (max-width:1180px){.dash{grid-template-columns:minmax(0,1fr)}.dash .mapcard{order:-1}}
input::placeholder{color:#8A8A8A}
html{scroll-behavior:smooth}
@media (prefers-reduced-motion: reduce){*{transition:none !important}html{scroll-behavior:auto}}
</style>
</head>
<body>
<div id="app"></div>
<script type="application/json" id="geo">''' + topo + '''</script>
<script>
(function () {
''' + runtime + '\n' + c + '\n' + T + '\n' + SHELL + '''
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
</script>
</body>
</html>
'''
open(os.path.join(ROOT,'alerta-de-chuva.html'), 'w').write(html)
print('ok', len(html), 'regions', list(regions))
