// Globo do tempo do próprio site: desenhado pela placa de vídeo (WebGL), leve e sem quadro de outro site.
// Dados: /data/globo-tempo.json e .bin (server/globo-tempo.js), medições reais dos aeroportos do mundo.
// Mapa: /data/mundo-110m.json (Natural Earth 1:110m, domínio público).
//
// Este arquivo vira o script /js/globo-tempo.<versão>.js, que o mapa do tempo (server/mapa-tempo.js) só
// baixa quando alguém abre a visão de globo. Escrito em JS simples (sem crases nem módulos) para rodar em
// qualquer celular.
//
//   var g = GT(caixa, { cam: 'vento', lugar: {lat, lon, nome}, info: function (texto) {...}, zoom: function (z, min, max) {...} })
//   g.camada('temperatura'); g.zoom(1.7); g.lugar({...}); g.parar(); g.ligar();
// Devolve null se o aparelho não tiver WebGL (aí o mapa usa o globo do nullschool, como antes).
/* eslint-disable no-var */
function GT(box, O) {
  var D = Math.PI / 180;
  var gcv = document.createElement('canvas'), ocv = document.createElement('canvas'), tcv = document.createElement('canvas');
  gcv.className = 'gt-c gt-gl'; tcv.className = 'gt-c gt-tr'; ocv.className = 'gt-c gt-ov';
  var gl = null;
  try { gl = gcv.getContext('webgl', { antialias: false, alpha: true, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'high-performance' }); } catch (e) { gl = null; }
  if (!gl) return null;
  var wrap = document.createElement('div'); wrap.className = 'gt';
  var card = document.createElement('div'); card.className = 'gt-card'; card.hidden = true;
  var leg = document.createElement('div'); leg.className = 'gt-leg';
  var est = document.createElement('div'); est.className = 'gt-est'; est.textContent = 'Carregando as medições…';
  wrap.appendChild(gcv); wrap.appendChild(tcv); wrap.appendChild(ocv); wrap.appendChild(leg); wrap.appendChild(est); wrap.appendChild(card);
  box.appendChild(wrap);
  var octx = ocv.getContext('2d'), tctx = tcv.getContext('2d');
  // sem aceleração de vídeo (o navegador desenha o 3D no processador): começa com bem menos pixels
  var REND = ''; try { var ri = gl.getExtension('WEBGL_debug_renderer_info'); REND = ri ? String(gl.getParameter(ri.UNMASKED_RENDERER_WEBGL)) : ''; } catch (e) {}
  var SOFT = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(REND);

  // ---------- camadas ----------
  // [grandeza, mínimo, máximo, unidade, cores [valor, cor, opacidade], partículas de vento, texto]
  var SO = ' Só há cor perto de onde há medição (no oceano fica sem cor). Toque num lugar para ver a medição.';
  var TEMP = [[-30, '#5b2a86', 1], [-15, '#3060cf', 1], [0, '#4fb9e8', 1], [10, '#6fd3a0', 1], [18, '#d9e36a', 1], [25, '#f6b23c', 1], [32, '#ea5a2c', 1], [40, '#b5122f', 1]];
  var VENTO = [[0, '#20406a', 0.35], [8, '#2a8fbd', 0.75], [18, '#33b07a', 0.9], [30, '#c9d43a', 1], [45, '#f59a24', 1], [65, '#e43b3b', 1], [90, '#9b1c6e', 1]];
  var CAM = {
    satelite: ['nuv', 0, 100, '%', [[0, '#ffffff', 0], [30, '#c9d6e6', 0.25], [70, '#e8eef6', 0.6], [100, '#ffffff', 0.85]], 0, 'No globo não há foto de satélite: mostra a cobertura de nuvens medida agora nos aeroportos.'],
    radar: ['chu', 0, 3, '', [[0, '#3fb8f0', 0], [0.5, '#3fb8f0', 0.15], [1, '#3fb8f0', 0.85], [2, '#2d5be3', 0.95], [3, '#d61f8c', 1]], 0, 'No globo não há radar: mostra onde está chovendo agora nos aeroportos (fraca, moderada ou forte).'],
    chuva: ['chu', 0, 3, '', [[0, '#3fb8f0', 0], [0.5, '#3fb8f0', 0.15], [1, '#3fb8f0', 0.85], [2, '#2d5be3', 0.95], [3, '#d61f8c', 1]], 0, 'Onde está chovendo agora nos aeroportos: fraca, moderada ou forte.'],
    temporais: ['ray', 0, 1, '', [[0, '#ffd60a', 0], [0.25, '#ffd60a', 0.2], [1, '#ffd60a', 1]], 0, 'Aeroportos com trovoada agora (raios e temporal na estação).'],
    nuvens: ['nuv', 0, 100, '%', [[0, '#ffffff', 0], [30, '#c9d6e6', 0.25], [70, '#e8eef6', 0.6], [100, '#ffffff', 0.85]], 0, 'Cobertura de nuvens medida agora nos aeroportos.'],
    vento: ['vel', 0, 100, 'km/h', VENTO, 1, 'Vento medido agora nos aeroportos, em km/h. As linhas mostram para onde ele sopra.'],
    rajadas: ['raj', 0, 120, 'km/h', VENTO, 1, 'Rajadas medidas agora nos aeroportos, em km/h (onde não houve rajada, o vento médio).'],
    temperatura: ['t', -30, 42, '°C', TEMP, 0, 'Temperatura do ar medida agora nos aeroportos.'],
    massas: ['t', -30, 42, '°C', TEMP, 1, 'No globo: temperatura medida perto do chão e o vento (não há medição a 1.500 m de altitude). Ar frio em azul, quente em laranja.'],
    umidade: ['ur', 0, 100, '%', [[0, '#a0522d', 1], [25, '#d8a24a', 1], [50, '#cfd88a', 1], [75, '#5fb6d9', 1], [100, '#1f4fd1', 1]], 0, 'Umidade relativa do ar medida agora. Abaixo de 30% é tempo muito seco.'],
    pressao: ['p', 975, 1040, 'hPa', [[975, '#6d2bb5', 1], [995, '#3a72e8', 1], [1008, '#7cc3e8', 1], [1016, '#e9e2b0', 1], [1026, '#f2a541', 1], [1040, '#d1495b', 1]], 1, 'Pressão ao nível do mar medida agora: baixa (azul) traz chuva e vento, alta (laranja) tempo firme.']
  };
  var cam = CAM[O.cam] ? O.cam : 'vento';

  // ---------- WebGL ----------
  var VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.0,1.0);}';
  var FS = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n' +
    'uniform sampler2D uL,uF,uP,uT;uniform vec4 uD;uniform vec2 uC;uniform float uR,uOn,uB,uDOn;uniform vec3 uE,uN,uK;' +
    'void main(){vec2 p=(gl_FragCoord.xy-uC)/uR;float r2=dot(p,p);' +
    'if(r2>1.0){float d=sqrt(r2);float g=exp(-(d-1.0)*22.0)*0.6;gl_FragColor=vec4(vec3(0.3,0.58,1.0)*g,g);return;}' +
    'float z=sqrt(1.0-r2);vec3 w=uE*p.x+uN*p.y+uK*z;' +
    'vec2 uv=vec2(atan(w.x,w.z)*0.1591549+0.5,0.5-asin(clamp(w.y,-1.0,1.0))*0.3183099);' +
    'float l=texture2D(uL,uv).r;vec3 c=mix(vec3(0.03,0.07,0.13),vec3(0.13,0.17,0.22),l);' +
    // cor em faixas (como num mapa de isolinhas) e borda nítida onde as medições acabam, em vez de manchas borradas
    'if(uOn>0.5){vec4 f=texture2D(uF,uv);' +
    // de perto: dentro da região detalhada (pedaços de 0,125°) usa a textura fina no lugar da grade de 1°
    'if(uDOn>0.5){float lo=atan(w.x,w.z)*57.29578,la=asin(clamp(w.y,-1.0,1.0))*57.29578;float dl=mod(lo-uD.x+720.0,360.0),dy=uD.y-la;if(dl<uD.z&&dy>0.0&&dy<uD.w){vec4 q=texture2D(uT,vec2(dl/uD.z,dy/uD.w));if(q.b>0.004)f=mix(f,q/q.b,q.b);}}' +
    'if(f.a>0.004){float v=mix(clamp(f.r/f.a,0.0,1.0),f.g,smoothstep(0.05,0.3,f.a));v=(floor(v*uB)+0.5)/uB;vec4 k=texture2D(uP,vec2(v,0.5));c=mix(c,k.rgb,k.a*smoothstep(0.1,0.42,f.a)*0.85);}}' +
    'c*=0.5+0.5*z;c+=vec3(0.18,0.42,0.9)*pow(1.0-z,3.0)*0.45;gl_FragColor=vec4(c,1.0);}';
  function sh(t, s) { var x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; }
  var pr = gl.createProgram();
  try { gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('link'); } catch (e) { wrap.remove(); return null; }
  // linhas de costa e fronteiras: projetadas pela placa de vídeo (antes, milhares de pontos por quadro no processador)
  var LVS = 'attribute vec3 p;uniform vec3 uE,uN,uK;uniform vec2 uS,uO;varying float vz;void main(){vz=dot(p,uK);gl_Position=vec4(dot(p,uE)*uS.x+uO.x,dot(p,uN)*uS.y+uO.y,0.0,1.0);}';
  var LFS = 'precision mediump float;uniform vec4 uCor;varying float vz;void main(){if(vz<0.0)discard;gl_FragColor=uCor*smoothstep(0.0,0.08,vz);}';
  var lp = gl.createProgram();
  try { gl.attachShader(lp, sh(gl.VERTEX_SHADER, LVS)); gl.attachShader(lp, sh(gl.FRAGMENT_SHADER, LFS)); gl.linkProgram(lp); if (!gl.getProgramParameter(lp, gl.LINK_STATUS)) throw new Error('link'); } catch (e) { wrap.remove(); return null; }
  var aP = gl.getAttribLocation(lp, 'p'), UL = {};
  ['uE', 'uN', 'uK', 'uS', 'uO', 'uCor'].forEach(function (n) { UL[n] = gl.getUniformLocation(lp, n); });
  gl.useProgram(pr);
  var bq = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bq); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  var aL = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(aL); gl.vertexAttribPointer(aL, 2, gl.FLOAT, false, 0, 0);
  var U = {}; ['uL', 'uF', 'uP', 'uT', 'uD', 'uDOn', 'uC', 'uR', 'uOn', 'uB', 'uE', 'uN', 'uK'].forEach(function (n) { U[n] = gl.getUniformLocation(pr, n); });
  function tex(u, rep) {
    var t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, rep ? gl.REPEAT : gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return t;
  }
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  var tL = tex(0, true), tF = tex(1, false), tP = tex(2, false), tD = tex(3, false);
  gl.uniform1i(U.uL, 0); gl.uniform1i(U.uF, 1); gl.uniform1i(U.uP, 2); gl.uniform1i(U.uT, 3);
  var temCampo = false;

  // ---------- vista ----------
  var L0 = O.lugar || null;
  var lon0 = L0 ? L0.lon : -50, lat0 = L0 ? Math.max(-60, Math.min(60, L0.lat)) : -12;
  var ZMIN = 0.75, ZMAX = 8, z = L0 ? 2 : 1, zAlvo = z;
  var W = 0, H = 0, dpr = 1, gd = 1, gq = SOFT ? 0.4 : 1, lento = 0, tDes = 0, R0 = 100, E = [1, 0, 0], N = [0, 1, 0], K = [0, 0, 1];
  var sujo = true, vivo = true, visivel = true, raf = 0, mexendo = 0;
  function base() {
    var cl = Math.cos(lon0 * D), sl = Math.sin(lon0 * D), cp = Math.cos(lat0 * D), sp = Math.sin(lat0 * D);
    E = [cl, 0, -sl]; N = [-sp * sl, cp, -sp * cl]; K = [cp * sl, sp, cp * cl];
  }
  function medir() {
    var w = box.clientWidth, h = box.clientHeight; if (w < 20 || h < 20) return false;
    var px = w * h, d = Math.min(window.devicePixelRatio || 1, 2);
    if (px * d * d > 2.6e6) d = Math.max(1, Math.sqrt(2.6e6 / px)); // celular grande: menos pixels, mesmo visual
    // a placa de vídeo calcula cada pixel do globo: limita a quantidade (tela grande ou placa fraca não trava a página)
    var g = Math.min(d, Math.sqrt((grosso ? 0.9e6 : 1.5e6) / px)) * gq;
    if (w === W && h === H && d === dpr && g === gd) return true;
    W = w; H = h; dpr = d; gd = g; R0 = Math.min(w, h) / 2 - 22;
    ocv.width = Math.round(w * d); ocv.height = Math.round(h * d);
    gcv.width = Math.round(w * g); gcv.height = Math.round(h * g);
    // o rastro do vento é redesenhado a cada quadro: em resolução menor ele custa 2 a 3 vezes menos e parece igual
    tdpr = Math.min(d, 1.25); tcv.width = Math.round(w * tdpr); tcv.height = Math.round(h * tdpr);
    gl.viewport(0, 0, gcv.width, gcv.height);
    sujo = true; return true;
  }
  function raio() { return R0 * z; }
  // lon/lat (graus) → tela (px CSS), com z > 0 quando está na frente
  function proj(lon, lat, o) {
    var cl = Math.cos(lat * D), x = cl * Math.sin(lon * D), y = Math.sin(lat * D), zz = cl * Math.cos(lon * D);
    return projV(x, y, zz, o);
  }
  function projV(x, y, zz, o) {
    var r = raio();
    o[0] = W / 2 + (x * E[0] + y * E[1] + zz * E[2]) * r;
    o[1] = H / 2 - (x * N[0] + y * N[1] + zz * N[2]) * r;
    o[2] = x * K[0] + y * K[1] + zz * K[2];
    return o;
  }
  // tela → lon/lat (null fora do globo)
  function desproj(sx, sy) {
    var r = raio(), px = (sx - W / 2) / r, py = -(sy - H / 2) / r, r2 = px * px + py * py;
    if (r2 > 1) return null;
    var pz = Math.sqrt(1 - r2);
    var x = E[0] * px + N[0] * py + K[0] * pz, y = E[1] * px + N[1] * py + K[1] * pz, zz = E[2] * px + N[2] * py + K[2] * pz;
    return [Math.atan2(x, zz) / D, Math.asin(Math.max(-1, Math.min(1, y))) / D];
  }

  // ---------- mapa (terra e fronteiras) ----------
  var costa = null, front = null; // Float32Array de x,y,z por ponto, com NaN separando as linhas
  function linhas3d(ls) {
    var n = 0; ls.forEach(function (l) { n += l.length + 1; }); // folga para as quebras
    var a = new Float32Array(n * 3), k = 0;
    ls.forEach(function (l) {
      for (var i = 0; i < l.length; i += 2) {
        // a borda do mapa (linha da data e o fundo da Antártida) não é costa: quebra a linha ali
        if (i && ((Math.abs(l[i]) > 179.9 && Math.abs(l[i - 2]) > 179.9) || (l[i + 1] < -84 && l[i - 1] < -84))) { a[k++] = NaN; a[k++] = NaN; a[k++] = NaN; }
        var cl = Math.cos(l[i + 1] * D); a[k++] = cl * Math.sin(l[i] * D); a[k++] = Math.sin(l[i + 1] * D); a[k++] = cl * Math.cos(l[i] * D);
      }
      a[k++] = NaN; a[k++] = NaN; a[k++] = NaN;
    });
    return a;
  }
  function linhasGL(a) {
    var v = [], i;
    for (i = 3; i < a.length; i += 3) {
      if (a[i] !== a[i] || a[i - 3] !== a[i - 3]) continue;
      v.push(a[i - 3], a[i - 2], a[i - 1], a[i], a[i + 1], a[i + 2]);
    }
    var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    return { b: b, n: v.length / 3 };
  }
  function terra(m) {
    var maxT = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048;
    var tw = maxT >= 4096 && Math.min(screen.width, screen.height) > 700 && !grosso ? 4096 : 2048, th = tw / 2;
    var c = document.createElement('canvas'); c.width = tw; c.height = th;
    var x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, tw, th); x.fillStyle = '#fff';
    // ilhas que cruzam a linha da data (Fiji, Chukotka) iriam virar uma faixa em volta do planeta:
    // a longitude é desenrolada (sem saltos de 360°) e o anel é pintado também deslocado uma volta para cada lado
    x.beginPath();
    m.terra.forEach(function (r) {
      var u = [], ant = r[0];
      for (var i = 0; i < r.length; i += 2) { var lo = r[i]; while (lo - ant > 180) lo -= 360; while (ant - lo > 180) lo += 360; u.push(lo); ant = lo; }
      [-360, 0, 360].forEach(function (d) {
        for (var i = 0; i < r.length; i += 2) { var px = (u[i / 2] + d + 180) / 360 * tw, py = (90 - r[i + 1]) / 180 * th; if (i) x.lineTo(px, py); else x.moveTo(px, py); }
        x.closePath();
      });
    });
    x.fill();
    x.fillRect(0, (90 + 85.5) / 180 * th, tw, th); // o fundo da Antártida, até o polo
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tL);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    costa = linhasGL(linhas3d(m.terra)); front = linhasGL(linhas3d(m.fronteiras));
    sujo = true; pede();
  }

  // ---------- dados ----------
  var M = null, G = {}, ESTS = [], EST3 = null;
  function decod(buf) {
    var b = new Uint8Array(buf), n = M.w * M.h;
    M.ordem.forEach(function (nome, j) {
      var a = new Uint8Array(n), o = j * n;
      for (var i = 0; i < n; i++) a[i] = (i % M.w ? a[i - 1] + b[o + i] : b[o + i]) & 255;
      G[nome] = a;
    });
    // velocidade do vento (para a cor) e vento em km/h (para as partículas)
    var su = M.escalas.u, sv = M.escalas.v, u = G.u, v = G.v, vel = new Uint8Array(n);
    UU = new Float32Array(n); VV = new Float32Array(n); CF = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      CF[i] = G.conf[i] ? (G.conf[i] - 1) / 254 : 0;
      if (!u[i] || !v[i]) continue;
      var uu = su[0] + (u[i] - 1) / 254 * (su[1] - su[0]), vv = sv[0] + (v[i] - 1) / 254 * (sv[1] - sv[0]);
      UU[i] = uu; VV[i] = vv;
      vel[i] = 1 + Math.round(Math.min(1, Math.sqrt(uu * uu + vv * vv) / 120) * 254);
    }
    G.vel = vel; M.escalas.vel = [0, 120];
  }
  var UU = null, VV = null, CF = null;
  function depois(fn) { if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 400 }); else setTimeout(fn, 16); }
  function carregar() {
    var j = fetch('/data/globo-tempo.json').then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    var b = fetch('/data/globo-tempo.bin').then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); });
    Promise.all([j, b]).then(function (x) {
      if (!vivo) return;
      // em etapas curtas, uma por vez quando o navegador está livre: a página nunca trava esperando o globo
      depois(function () {
        if (!vivo) return; M = x[0]; decod(x[1]); ESTS = M.est; PEDS = {}; PEDL = [];
        depois(function () {
          if (!vivo) return;
          var e3 = new Float32Array(ESTS.length * 3);
          ESTS.forEach(function (e, i) { var cl = Math.cos(e[1] * D); e3[i * 3] = cl * Math.sin(e[2] * D); e3[i * 3 + 1] = Math.sin(e[1] * D); e3[i * 3 + 2] = cl * Math.cos(e[2] * D); });
          EST3 = e3;
          depois(function () { if (!vivo) return; campo(); rodape(); sujo = true; pede(); });
        });
      });
    }).catch(function () { est.textContent = 'Não deu para carregar as medições agora. Tente de novo em instantes.'; });
  }
  function hex(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }
  function cor(st, v) {
    if (v <= st[0][0]) return hex(st[0][1]).concat(st[0][2]);
    for (var i = 1; i < st.length; i++) if (v <= st[i][0]) {
      var a = st[i - 1], b = st[i], t = (v - a[0]) / (b[0] - a[0]), ca = hex(a[1]), cb = hex(b[1]);
      return [ca[0] + (cb[0] - ca[0]) * t, ca[1] + (cb[1] - ca[1]) * t, ca[2] + (cb[2] - ca[2]) * t, a[2] + (b[2] - a[2]) * t];
    }
    var l = st[st.length - 1]; return hex(l[1]).concat(l[2]);
  }
  function campo() {
    var c = CAM[cam]; if (!M || !G[c[0]]) return;
    var g = G[c[0]], conf = G.conf, sc = M.escalas[c[0]], w = M.w, h = M.h, n = w * h, px = new Uint8Array(n * 4);
    // R = valor pré-multiplicado pela confiança (a borda sem dado não puxa a cor para o mínimo); G = valor puro (sem serrilhado nas faixas)
    for (var i = 0; i < n; i++) {
      if (!g[i] || !conf[i]) continue;
      var val = sc[0] + (g[i] - 1) / 254 * (sc[1] - sc[0]);
      var t = Math.max(0, Math.min(1, (val - c[1]) / (c[2] - c[1]))), a = (conf[i] - 1) / 254;
      px[i * 4] = Math.round(t * a * 255); px[i * 4 + 1] = Math.round(t * 255); px[i * 4 + 3] = Math.round(a * 255);
    }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tF);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    BASEPX = px;
    var lut = new Uint8Array(256 * 4);
    for (var k = 0; k < 256; k++) { var v = c[1] + k / 255 * (c[2] - c[1]), q = cor(c[4], v); lut[k * 4] = q[0]; lut[k * 4 + 1] = q[1]; lut[k * 4 + 2] = q[2]; lut[k * 4 + 3] = Math.round(q[3] * 255); }
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tP);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, lut);
    temCampo = true;
    legenda();
    if (z >= ZDET) foca(true);
  }
  function legenda() {
    var c = CAM[cam], st = c[4];
    var grad = st.map(function (s) { var q = hex(s[1]); return 'rgba(' + q[0] + ',' + q[1] + ',' + q[2] + ',' + Math.max(0.25, s[2]) + ') ' + Math.round((s[0] - c[1]) / (c[2] - c[1]) * 100) + '%'; }).join(',');
    var rot = c[0] === 'chu' ? ['fraca', 'forte'] : c[0] === 'ray' ? ['', 'trovoada'] : [fmt(c[1]) + (c[3] ? ' ' + c[3] : ''), fmt(c[2]) + (c[3] ? ' ' + c[3] : '')];
    leg.innerHTML = '<i style="background:linear-gradient(90deg,' + grad + ')"></i><span>' + rot[0] + '</span><span>' + rot[1] + '</span>';
  }
  function fmt(v) { return String(Math.round(v)).replace('-', '−'); }
  function rodape() {
    if (!M) return;
    var min = Math.max(0, Math.round((Date.now() - Date.parse(M.at)) / 60000));
    est.textContent = ESTS.length.toLocaleString('pt-BR') + ' estações · medido ' + (min < 2 ? 'agora' : 'há ' + (min < 90 ? min + ' min' : Math.round(min / 60) + ' h'));
  }

  // ---------- nível de detalhe ----------
  // Como num jogo: de longe, a grade do mundo (1°); ao aproximar (z >= ZDET), o globo pede só os pedaços de 15° que
  // estão na tela, com células de 0,125° (8x mais fino), e o contorno 1:50m desses mesmos pedaços. O que está fora
  // da tela não é baixado nem desenhado. Enquanto um pedaço não chega, aquela parte mostra a grade de 1°.
  var ZDET = 2.2, PN = 120, PG = 15, PEDS = {}, PEDL = [], PEDQ = {}, C50 = {}, C50Q = {}, DET = null, BASEPX = null, uVis = [], tFoco = 0, tCompoe = 0;
  function camposDe() { var c = CAM[cam], l = c[0] === 'vel' ? ['u', 'v'] : [c[0]]; if (c[5] && c[0] !== 'vel') l.push('u', 'v'); return l; }
  function visiveis() {
    // amostra a tela numa grade e anota quais pedaços aparecem
    var s = {};
    for (var j = 0; j <= 8; j++) for (var i = 0; i <= 10; i++) {
      var ll = desproj(i / 10 * W, j / 8 * H); if (!ll) continue;
      s[Math.min(23, Math.floor((ll[0] + 180) / PG)) + '-' + Math.min(11, Math.max(0, Math.floor((90 - ll[1]) / PG)))] = 1;
    }
    return Object.keys(s);
  }
  function decPed(buf, nomes) {
    var b = new Uint8Array(buf), n = PN * PN, o = {};
    nomes.concat('conf').forEach(function (nome, j) {
      var a = new Uint8Array(n), k = j * n;
      for (var i = 0; i < n; i++) a[i] = (i % PN ? a[i - 1] + b[k + i] : b[k + i]) & 255;
      o[nome] = a;
    });
    return o;
  }
  function semDetalhe() { uVis = []; if (DET) { DET = null; sujo = true; pede(); } }
  // final = o globo parou: monta a textura fina; durante o movimento só adianta os pedidos
  function foca(final) {
    if (!M || !W) return;
    if (z < ZDET) return semDetalhe();
    var vis = visiveis();
    if (!vis.length || vis.length > 24) return semDetalhe();
    uVis = vis;
    var cs = camposDe().join('+');
    vis.forEach(function (k) {
      var kk = cs + '|' + k;
      if (!PEDS[kk] && !PEDQ[kk]) {
        PEDQ[kk] = 1;
        fetch('/data/globo-detalhe/' + (M.ver || 'x') + '/' + cs + '/' + k + '.bin').then(function (r) { return r.ok ? r.arrayBuffer() : null; }).then(function (b) {
          delete PEDQ[kk]; if (!b || !vivo) return;
          PEDS[kk] = decPed(b, cs.split('+')); PEDL.push(kk);
          if (PEDL.length > 90) delete PEDS[PEDL.shift()]; // memória limitada: sai o pedaço mais antigo
          agenda();
        }).catch(function () { delete PEDQ[kk]; });
      }
      if (!C50[k] && !C50Q[k]) {
        C50Q[k] = 1;
        fetch('/data/mundo-50m/' + k + '.json').then(function (r) { return r.json(); }).then(function (o) {
          delete C50Q[k]; if (!vivo) return; C50[k] = { c: linhasGL(linhas3d(o.c)), f: linhasGL(linhas3d(o.f)) };
          sujo = true; pede();
        }).catch(function () { delete C50Q[k]; });
      }
    });
    if (final) compoe();
  }
  function agenda() { clearTimeout(tCompoe); tCompoe = setTimeout(function () { if (vivo && !mexendo) compoe(); }, 90); }
  function bil(a, w, h, gx, gy, k, st) {
    var x0 = Math.max(0, Math.min(w - 1, Math.floor(gx))), y0 = Math.max(0, Math.min(h - 1, Math.floor(gy))), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
    var fx = Math.max(0, Math.min(1, gx - x0)), fy = Math.max(0, Math.min(1, gy - y0));
    return (a[(y0 * w + x0) * st + k] * (1 - fx) + a[(y0 * w + x1) * st + k] * fx) * (1 - fy) + (a[(y1 * w + x0) * st + k] * (1 - fx) + a[(y1 * w + x1) * st + k] * fx) * fy;
  }
  // Retângulo dos pedaços da tela. Começa vazio (canal azul 0 = ainda sem pedaço: a placa de vídeo mostra a grade de 1°)
  // e cada pedaço que chega é copiado só no seu lugar (120 x 120), sem refazer o resto.
  var BUF = new Uint8Array(PN * PN * 4);
  function compoe() {
    var vis = uVis; if (!M || !vis.length || z < ZDET) return;
    var cs = camposDe().join('+'), xs = {}, y0 = 99, y1 = -1;
    vis.forEach(function (k) { var q = k.split('-'); xs[+q[0]] = 1; y0 = Math.min(y0, +q[1]); y1 = Math.max(y1, +q[1]); });
    // colunas: a menor faixa contínua (pode atravessar a linha da data)
    var cols = Object.keys(xs).map(Number).sort(function (a, b) { return a - b; }), ini = cols[0], gap = 0;
    for (var i = 0; i < cols.length && cols.length > 1; i++) { var d = (cols[(i + 1) % cols.length] - cols[i] + 24) % 24; if (d > gap) { gap = d; ini = cols[(i + 1) % cols.length]; } }
    var nx = cols.length > 1 ? 24 - gap + 1 : 1, ny = y1 - y0 + 1;
    if (nx * ny > 24) return semDetalhe();
    var chave = cs + '|' + cam + '|' + ini + '|' + y0 + '|' + nx + '|' + ny, mudou = false;
    if (!DET || DET.chave !== chave) {
      var w = nx * PN, h = ny * PN, vento = !!CAM[cam][5];
      gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tD);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      DET = { chave: chave, cs: cs, ini: ini, y0: y0, nx: nx, ny: ny, lonA: -180 + ini * PG, latT: 90 - y0 * PG, sl: nx * PG, sa: ny * PG, w: w, h: h, ok: new Uint8Array(nx * ny),
        uu: vento ? new Float32Array(w * h) : null, vv: vento ? new Float32Array(w * h) : null, cf: vento ? new Float32Array(w * h) : null };
      mudou = true;
    }
    for (var ty = 0; ty < ny; ty++) for (var tx = 0; tx < nx; tx++) {
      if (DET.ok[ty * nx + tx]) continue;
      var pd = PEDS[cs + '|' + ((ini + tx) % 24) + '-' + (y0 + ty)];
      if (pd) { enche(tx, ty, pd); DET.ok[ty * nx + tx] = 1; mudou = true; }
    }
    if (mudou) { sujo = true; pede(); }
  }
  function enche(tx, ty, pd) {
    var c = CAM[cam], sc = M.escalas[c[0]], su = M.escalas.u, sv = M.escalas.v, w = DET.w, px = BUF;
    px.fill(0);
    for (var y = 0; y < PN; y++) for (var x = 0; x < PN; x++) {
      var ii = y * PN + x, o = (ty * PN + y) * w + tx * PN + x, cb = pd.conf[ii];
      if (!cb) continue; // sem medição perto: fica a grade de 1° (azul 0), sem degrau na borda
      px[ii * 4 + 2] = 255;
      var a = (cb - 1) / 254, U1 = NaN, V1 = NaN, val = NaN;
      if (pd.u && pd.u[ii] && pd.v[ii]) { U1 = su[0] + (pd.u[ii] - 1) / 254 * (su[1] - su[0]); V1 = sv[0] + (pd.v[ii] - 1) / 254 * (sv[1] - sv[0]); if (DET.uu) { DET.uu[o] = U1; DET.vv[o] = V1; DET.cf[o] = a; } }
      if (c[0] === 'vel') val = Math.sqrt(U1 * U1 + V1 * V1); else if (pd[c[0]][ii]) val = sc[0] + (pd[c[0]][ii] - 1) / 254 * (sc[1] - sc[0]);
      if (val === val) { var t = Math.max(0, Math.min(1, (val - c[1]) / (c[2] - c[1]))); px[ii * 4] = Math.round(t * a * 255); px[ii * 4 + 1] = Math.round(t * 255); px[ii * 4 + 3] = Math.round(a * 255); }
    }
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, tD);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, tx * PN, ty * PN, PN, PN, gl.RGBA, gl.UNSIGNED_BYTE, px);
  }

  // ---------- desenho ----------
  var tmp = [0, 0, 0];
  function desenhaGL() {
    var r = raio() * gd;
    gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, bq); gl.enableVertexAttribArray(aL); gl.vertexAttribPointer(aL, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(U.uC, gcv.width / 2, gcv.height / 2); gl.uniform1f(U.uR, r);
    gl.uniform3f(U.uE, E[0], E[1], E[2]); gl.uniform3f(U.uN, N[0], N[1], N[2]); gl.uniform3f(U.uK, K[0], K[1], K[2]);
    gl.uniform1f(U.uOn, temCampo ? 1 : 0);
    gl.uniform1f(U.uDOn, DET ? 1 : 0); if (DET) gl.uniform4f(U.uD, DET.lonA, DET.latT, DET.sl, DET.sa);
    var cg = CAM[cam][0]; gl.uniform1f(U.uB, cg === 'chu' || cg === 'ray' || cg === 'nuv' ? 255 : 18);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // de perto, o contorno fino (1:50m) só dos pedaços da tela; de longe, o mundo todo em 1:110m
    var fino = z >= ZDET && uVis.length && uVis.every(function (k) { return C50[k]; });
    gl.useProgram(lp); gl.enableVertexAttribArray(aP); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform3f(UL.uE, E[0], E[1], E[2]); gl.uniform3f(UL.uN, N[0], N[1], N[2]); gl.uniform3f(UL.uK, K[0], K[1], K[2]);
    gl.uniform2f(UL.uS, raio() / (W / 2), raio() / (H / 2));
    var px = 2 / gcv.width, py = 2 / gcv.height, grossa = gd >= 1.4 || z > 3;
    function lin(o, a, c, passes) {
      if (!o || !o.n) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, o.b); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);
      gl.uniform4f(UL.uCor, c[0] * a, c[1] * a, c[2] * a, a);
      for (var i = 0; i < passes.length; i += 2) { gl.uniform2f(UL.uO, passes[i] * px, passes[i + 1] * py); gl.drawArrays(gl.LINES, 0, o.n); }
    }
    var um = [0, 0], dois = grossa ? [0, 0, 1, 0, 0, 1] : [0, 0];
    if (fino) uVis.forEach(function (k) { lin(C50[k].f, 0.2, [1, 1, 1], um); }); else lin(front, 0.2, [1, 1, 1], um);
    if (fino) uVis.forEach(function (k) { lin(C50[k].c, 0.42, [0.84, 0.9, 0.96], dois); }); else lin(costa, 0.42, [0.84, 0.9, 0.96], dois);
    gl.disable(gl.BLEND);
  }
  function valorEst(e) {
    var c = CAM[cam][0];
    if (c === 't') return e[3] == null ? null : fmt(e[3]) + '°';
    if (c === 'vel') return e[6] == null ? null : e[6] + '';
    if (c === 'raj') return e[7] != null ? e[7] + '' : e[6] == null ? null : e[6] + '';
    if (c === 'ur') { var u = ur(e[3], e[4]); return u == null ? null : u + '%'; }
    if (c === 'p') return e[8] == null ? null : e[8] + '';
    if (c === 'nuv') return e[9] == null ? null : e[9] + '%';
    return null;
  }
  function ur(t, d) { if (t == null || d == null) return null; var f = function (x) { return Math.exp(17.625 * x / (243.04 + x)); }; return Math.round(Math.max(0, Math.min(100, 100 * f(d) / f(t)))); }
  function desenhaOv() {
    var ctx = octx; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // números das estações só bem de perto, espaçados e com o globo parado (mexendo, ficam só as cores)
    if (EST3 && z >= 4.5 && !mexendo && !movendo) {
      var ocup = {}, n = 0, cw = z >= 6 ? 64 : 84, ch = z >= 6 ? 42 : 52;
      ctx.font = '600 11px system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (var i = 0; i < ESTS.length && n < 70; i++) {
        projV(EST3[i * 3], EST3[i * 3 + 1], EST3[i * 3 + 2], tmp);
        if (tmp[2] < 0.2 || tmp[0] < 24 || tmp[1] < 20 || tmp[0] > W - 70 || tmp[1] > H - 56) continue;
        var t = valorEst(ESTS[i]); if (t == null) continue;
        var k = Math.floor(tmp[0] / cw) + ':' + Math.floor(tmp[1] / ch); if (ocup[k]) continue; ocup[k] = 1; n++;
        ctx.beginPath(); ctx.arc(tmp[0], tmp[1], 2, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(5,9,16,.8)'; ctx.strokeText(t, tmp[0], tmp[1] - 10);
        ctx.fillStyle = '#fff'; ctx.fillText(t, tmp[0], tmp[1] - 10);
      }
    }
    // lugar escolhido
    if (L0) {
      proj(L0.lon, L0.lat, tmp);
      if (tmp[2] > 0) {
        ctx.beginPath(); ctx.arc(tmp[0], tmp[1], 9, 0, 7); ctx.fillStyle = 'rgba(244,63,94,.25)'; ctx.fill();
        ctx.beginPath(); ctx.arc(tmp[0], tmp[1], 4.5, 0, 7); ctx.fillStyle = '#F43F5E'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
        if (L0.nome) { ctx.font = '700 12.5px system-ui,-apple-system,Segoe UI,Roboto,sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.65)'; ctx.strokeText(L0.nome, tmp[0] + 12, tmp[1]); ctx.fillStyle = '#fff'; ctx.fillText(L0.nome, tmp[0] + 12, tmp[1]); }
      }
    }
    // estação tocada
    if (sel != null && EST3) {
      projV(EST3[sel * 3], EST3[sel * 3 + 1], EST3[sel * 3 + 2], tmp);
      if (tmp[2] > 0) { ctx.beginPath(); ctx.arc(tmp[0], tmp[1], 6, 0, 7); ctx.lineWidth = 2.5; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.beginPath(); ctx.arc(tmp[0], tmp[1], 2.5, 0, 7); ctx.fillStyle = '#0EA5E9'; ctx.fill(); }
    }
  }

  // ---------- partículas de vento ----------
  var reduz = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var P = null, VW = [0, 0, 0];
  function ventoEm(lon, lat) {
    if (DET && DET.uu) {
      var dl = ((lon - DET.lonA) % 360 + 360) % 360, dy = DET.latT - lat;
      if (dl < DET.sl && dy > 0 && dy < DET.sa) {
        var gx = dl / PG * PN - 0.5, gy = dy / PG * PN - 0.5;
        if (!DET.ok[Math.min(DET.ny - 1, Math.floor(dy / PG)) * DET.nx + Math.min(DET.nx - 1, Math.floor(dl / PG))]) return ventoBase(lon, lat);
        var cc = bil(DET.cf, DET.w, DET.h, gx, gy, 0, 1);
        if (cc < 0.12) return null;
        VW[0] = bil(DET.uu, DET.w, DET.h, gx, gy, 0, 1); VW[1] = bil(DET.vv, DET.w, DET.h, gx, gy, 0, 1); VW[2] = cc; return VW;
      }
    }
    return ventoBase(lon, lat);
  }
  function ventoBase(lon, lat) {
    // bilinear na grade de 1°
    var gx = lon + 179.5, gy = 89.5 - lat;
    if (gy < 0 || gy > 179) return null;
    var x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
    var xa = (x0 + 360) % 360, xb = (x0 + 361) % 360, ya = y0, yb = Math.min(179, y0 + 1);
    var i00 = ya * 360 + xa, i10 = ya * 360 + xb, i01 = yb * 360 + xa, i11 = yb * 360 + xb;
    var c = CF[i00] * (1 - fx) * (1 - fy) + CF[i10] * fx * (1 - fy) + CF[i01] * (1 - fx) * fy + CF[i11] * fx * fy;
    if (c < 0.12) return null;
    var u = UU[i00] * (1 - fx) * (1 - fy) + UU[i10] * fx * (1 - fy) + UU[i01] * (1 - fx) * fy + UU[i11] * fx * fy;
    var v = VV[i00] * (1 - fx) * (1 - fy) + VV[i10] * fx * (1 - fy) + VV[i01] * (1 - fx) * fy + VV[i11] * fx * fy;
    VW[0] = u; VW[1] = v; VW[2] = c; return VW; // sem criar objeto a cada partícula
  }
  function nasce(p) {
    // nasce num ponto da tela que esteja sobre o globo (de perto, o globo é maior que a tela)
    var r = raio();
    for (var t = 0; t < 6; t++) {
      var sx = Math.random() * W, sy = Math.random() * H;
      if (r < Math.max(W, H)) { var a = Math.random() * 6.2832, rr = Math.sqrt(Math.random()) * r * 0.98; sx = W / 2 + Math.cos(a) * rr; sy = H / 2 + Math.sin(a) * rr; }
      var ll = desproj(sx, sy);
      if (ll && ventoEm(ll[0], ll[1])) { p[0] = ll[0]; p[1] = ll[1]; p[2] = 40 + Math.random() * 80; return; }
    }
    p[2] = 10 + Math.random() * 30; p[0] = NaN;
  }
  function particulas(limpar) {
    var ctx = tctx; ctx.setTransform(tdpr, 0, 0, tdpr, 0, 0);
    if (!CAM[cam][5] || !UU || reduz) { if (P) { ctx.clearRect(0, 0, W, H); P = null; } return false; }
    // quantidade pela área do globo na tela; ajusta aos poucos (nunca recria todas de uma vez durante o zoom)
    var vis = Math.min(Math.PI * raio() * raio(), W * H);
    var alvo = Math.round(Math.max(300, Math.min(grosso ? 800 : 1800, vis / 330)));
    if (!P) P = [];
    for (var i = 0; P.length < alvo && i < 120; i++) { var p = [0, 0, 0]; nasce(p); p[2] = Math.random() * p[2]; P.push(p); }
    if (P.length > alvo) P.length = alvo;
    if (limpar) ctx.clearRect(0, 0, W, H);
    else { ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = 'rgba(0,0,0,.92)'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over'; }
    var k = 0.007 / Math.pow(z, 0.75), a = [0, 0, 0], b = [0, 0, 0];
    var lotes = [[], [], [], []];
    for (var j = 0; j < P.length; j++) {
      var q = P[j];
      if (--q[2] <= 0 || q[0] !== q[0]) { nasce(q); continue; }
      var w = ventoEm(q[0], q[1]); if (!w) { q[2] = 0; continue; }
      var lon = q[0] + w[0] * k / Math.max(0.2, Math.cos(q[1] * D)), lat = q[1] + w[1] * k;
      proj(q[0], q[1], a); proj(lon, lat, b);
      q[0] = lon > 180 ? lon - 360 : lon < -180 ? lon + 360 : lon; q[1] = lat;
      if (a[2] < 0.05 || b[2] < 0.05 || b[0] < -20 || b[1] < -20 || b[0] > W + 20 || b[1] > H + 20) { q[2] = 0; continue; }
      var sp = Math.sqrt(w[0] * w[0] + w[1] * w[1]), li = sp < 8 ? 0 : sp < 18 ? 1 : sp < 32 ? 2 : 3;
      lotes[li].push(a[0], a[1], b[0], b[1]);
    }
    var al = [0.32, 0.5, 0.7, 0.9];
    ctx.lineWidth = 1.35; ctx.lineCap = 'round';
    lotes.forEach(function (l, i) {
      if (!l.length) return;
      ctx.beginPath(); for (var m = 0; m < l.length; m += 4) { ctx.moveTo(l[m], l[m + 1]); ctx.lineTo(l[m + 2], l[m + 3]); }
      ctx.strokeStyle = 'rgba(255,255,255,' + al[i] + ')'; ctx.stroke();
    });
    return true;
  }

  // ---------- laço de quadros ----------
  var fling = null, tUlt = 0;
  function pede() { if (!raf && vivo && visivel) { tDes = performance.now(); raf = requestAnimationFrame(quadro); } }
  function quadro(t) {
    raf = 0; if (!vivo || !visivel) return;
    if (!W && !medir()) { tDes = performance.now(); raf = requestAnimationFrame(quadro); return; }
    var dt = tUlt ? Math.min(50, t - tUlt) : 16; tUlt = t;
    var anim = false;
    if (fling) {
      var dec = Math.exp(-(t - fling.t0) / 325), vx = fling.vx * dec, vy = fling.vy * dec;
      if (Math.abs(vx) + Math.abs(vy) < 0.002) fling = null;
      else { gira(vx * dt, vy * dt); anim = true; }
    }
    if (Math.abs(zAlvo - z) > 0.002) { z += (zAlvo - z) * Math.min(1, dt / 70); if (Math.abs(zAlvo - z) <= 0.002) z = zAlvo; sujo = true; anim = true; }
    movendo = anim || voo;
    var mudou = sujo;
    if (sujo) {
      if (tDes && (anim || mexendo) && !document.hidden) { var iv = performance.now() - tDes; lento = iv > 50 ? lento + 1 : Math.max(0, lento - 1); if (lento > 4 && gq > 0.3) { gq = Math.max(0.3, gq * 0.7); lento = 0; medir(); } }
      tDes = 0; base(); desenhaGL(); desenhaOv(); sujo = false;
    }
    // enquanto a página rola, o vento espera (a rolagem fica lisa); no celular, 30 quadros por segundo bastam
    var part;
    if (mexendo || anim) { if (rastro) { tctx.setTransform(1, 0, 0, 1, 0, 0); tctx.clearRect(0, 0, tcv.width, tcv.height); rastro = false; } part = false; }
    else {
      var pula = !mudou && (t - rolou < 220 || (grosso && (quadros++ & 1)));
      part = pula ? !!(P && CAM[cam][5]) : particulas(mudou);
      if (part) rastro = true;
    }
    // um só laço de quadros: se algo já pediu o próximo quadro (giro, zoom, pedaço novo), não pede outro (antes os laços se multiplicavam e travavam a página)
    if (anim || part) { if (!raf) { tDes = performance.now(); raf = requestAnimationFrame(quadro); } }
    else tUlt = 0;
    // parou de mexer: aí sim desenha os números das estações
    if ((anim || mexendo) && t - tFoco > 300) { tFoco = t; foca(false); }
    if (!anim && !mexendo && fimMov) { fimMov = false; foca(true); desenhaOv(); }
  }
  var fimMov = false, movendo = false, voo = false, rastro = false, tdpr = 1, rolou = -1e9, quadros = 0;
  var grosso = !!(window.matchMedia && matchMedia('(pointer:coarse)').matches);
  function rolagem() { rolou = performance.now(); }
  window.addEventListener('scroll', rolagem, { passive: true });
  // dx, dy em px de tela → gira o globo (o ponto sob o dedo acompanha o dedo)
  function gira(dx, dy) {
    var r = raio();
    lon0 -= dx / r / D / Math.max(0.35, Math.cos(lat0 * D) * 0.6 + 0.4);
    lat0 = Math.max(-85, Math.min(85, lat0 + dy / r / D));
    if (lon0 > 180) lon0 -= 360; if (lon0 < -180) lon0 += 360;
    sujo = true; pede();
  }
  function zoomPara(nz) {
    zAlvo = Math.max(ZMIN, Math.min(ZMAX, nz)); fimMov = true; pede();
    if (O.zoom) O.zoom(zAlvo, ZMIN, ZMAX);
  }

  // ---------- toque, mouse e roda ----------
  var pts = {}, arr = null, pin = null, vs = [], toque0 = null, ultToque = 0;
  function xy(e) { var r = ocv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function nPts() { return Object.keys(pts).length; }
  ocv.addEventListener('pointerdown', function (e) {
    if (e.button && e.button !== 0) return;
    try { ocv.setPointerCapture(e.pointerId); } catch (er) { /* ok */ }
    pts[e.pointerId] = xy(e); fling = null; mexendo = 1;
    if (nPts() === 1) { arr = xy(e); vs = [[e.timeStamp, arr[0], arr[1]]]; toque0 = [arr[0], arr[1], e.timeStamp]; pin = null; }
    else if (nPts() === 2) { var k = Object.keys(pts), a = pts[k[0]], b = pts[k[1]]; pin = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, z: z, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; toque0 = null; arr = null; }
    e.preventDefault();
  });
  ocv.addEventListener('pointermove', function (e) {
    if (!pts[e.pointerId]) return;
    var p = xy(e); pts[e.pointerId] = p;
    if (pin && nPts() >= 2) {
      var k = Object.keys(pts), a = pts[k[0]], b = pts[k[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      z = zAlvo = Math.max(ZMIN, Math.min(ZMAX, pin.z * d / pin.d));
      gira(m[0] - pin.m[0], m[1] - pin.m[1]); pin.m = m;
      if (O.zoom) O.zoom(z, ZMIN, ZMAX);
    } else if (arr) {
      gira(p[0] - arr[0], p[1] - arr[1]); arr = p;
      vs.push([e.timeStamp, p[0], p[1]]); if (vs.length > 6) vs.shift();
      if (toque0 && Math.hypot(p[0] - toque0[0], p[1] - toque0[1]) > 7) toque0 = null;
    }
  });
  function solta(e) {
    if (!pts[e.pointerId]) return;
    delete pts[e.pointerId];
    var n = nPts();
    if (n === 1) { var k = Object.keys(pts); arr = pts[k[0]]; vs = [[e.timeStamp, arr[0], arr[1]]]; pin = null; return; }
    if (n > 0) return;
    mexendo = 0; fimMov = true;
    if (toque0 && e.type === 'pointerup' && e.timeStamp - toque0[2] < 400) {
      var p = toque0;
      if (e.timeStamp - ultToque < 320 && Math.hypot(p[0] - ultP[0], p[1] - ultP[1]) < 30) { ultToque = 0; zoomPara(zAlvo * 1.8); fecha(); }
      else { ultToque = e.timeStamp; ultP = p; toca(p[0], p[1]); }
    } else if (arr && vs.length > 1) {
      var a = vs[0], b = vs[vs.length - 1], dt = b[0] - a[0];
      if (dt > 0 && e.timeStamp - b[0] < 80) { var vx = (b[1] - a[1]) / dt, vy = (b[2] - a[2]) / dt; if (Math.hypot(vx, vy) > 0.15) fling = { vx: vx, vy: vy, t0: performance.now() }; }
    }
    arr = null; pin = null; toque0 = null; sujo = true; pede();
  }
  var ultP = [0, 0];
  ocv.addEventListener('pointerup', solta); ocv.addEventListener('pointercancel', solta);
  ocv.addEventListener('wheel', function (e) {
    e.preventDefault(); fling = null;
    var k = Math.exp(-Math.max(-120, Math.min(120, e.deltaMode ? e.deltaY * 33 : e.deltaY)) * 0.0022);
    zoomPara(zAlvo * k);
  }, { passive: false });
  ocv.addEventListener('dblclick', function (e) { e.preventDefault(); });

  // ---------- cartão da medição ----------
  var sel = null;
  var PONTOS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
  function tempo(wx) {
    var s = String(wx || ''), t = [];
    if (/TS/.test(s)) t.push('trovoada');
    if (/(^|\s)\+[A-Z]*(RA|SH)/.test(s)) t.push('chuva forte'); else if (/(^|\s)-[A-Z]*(RA|DZ)/.test(s)) t.push('chuva fraca'); else if (/RA|SHRA/.test(s)) t.push('chuva'); else if (/DZ/.test(s)) t.push('garoa');
    if (/SN/.test(s)) t.push('neve'); if (/GR|GS/.test(s)) t.push('granizo'); if (/FG/.test(s)) t.push('nevoeiro'); else if (/BR/.test(s)) t.push('névoa');
    if (/HZ|FU|DU|SA/.test(s)) t.push('névoa seca ou fumaça');
    return t.join(', ');
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function toca(sx, sy) {
    if (!EST3) return;
    var best = -1, bd = 34 * 34;
    for (var i = 0; i < ESTS.length; i++) {
      projV(EST3[i * 3], EST3[i * 3 + 1], EST3[i * 3 + 2], tmp);
      if (tmp[2] < 0) continue;
      var d = (tmp[0] - sx) * (tmp[0] - sx) + (tmp[1] - sy) * (tmp[1] - sy);
      if (d < bd) { bd = d; best = i; }
    }
    if (best < 0) { fecha(); if (O.info) O.info(CAM[cam][6] + SO); return; }
    sel = best; var e = ESTS[best];
    var linhas = [];
    if (e[3] != null) linhas.push(['Temperatura', fmt(e[3]) + ' °C']);
    var u = ur(e[3], e[4]); if (u != null) linhas.push(['Umidade', u + '%']);
    if (e[6] != null) linhas.push(['Vento', e[6] === 0 ? 'calmo' : e[6] + ' km/h' + (e[5] != null ? ' do ' + PONTOS[Math.round(e[5] / 45) % 8] : ' variável')]);
    if (e[7] != null) linhas.push(['Rajada', e[7] + ' km/h']);
    if (e[8] != null) linhas.push(['Pressão', e[8] + ' hPa']);
    if (e[9] != null) linhas.push(['Nuvens', e[9] === 0 ? 'céu limpo' : e[9] >= 100 ? 'encoberto' : e[9] + '% do céu']);
    var tp = tempo(e[10]); if (tp) linhas.push(['Agora', tp]);
    card.innerHTML = '<div class="gt-ch"><b>' + esc(e[12] ? e[12] : 'Aeroporto ' + e[0]) + '</b><button type="button" class="gt-x" aria-label="Fechar">×</button></div>' +
      '<p class="gt-cs">' + esc(e[0]) + ' · medido ' + (e[11] < 2 ? 'agora' : 'há ' + (e[11] < 90 ? e[11] + ' min' : Math.round(e[11] / 60) + ' h')) + '</p>' +
      '<dl>' + linhas.map(function (l) { return '<dt>' + l[0] + '</dt><dd>' + esc(l[1]) + '</dd>'; }).join('') + '</dl>';
    card.hidden = false; desenhaOv();
  }
  function fecha() { if (sel == null && card.hidden) return; sel = null; card.hidden = true; desenhaOv(); }
  card.addEventListener('click', function (e) { if (e.target.closest('.gt-x')) fecha(); });

  // ---------- visibilidade e tamanho ----------
  var ro = window.ResizeObserver ? new ResizeObserver(function () { if (medir()) { P = null; pede(); } }) : null;
  if (ro) ro.observe(box); else window.addEventListener('resize', function () { if (medir()) pede(); });
  var io = window.IntersectionObserver ? new IntersectionObserver(function (en) { visivel = en[0].isIntersecting && !document.hidden; if (visivel) { tUlt = 0; sujo = true; pede(); } }, { threshold: 0 }) : null;
  if (io) io.observe(box);
  function vis() { visivel = !document.hidden; if (visivel) { tUlt = 0; sujo = true; pede(); rodape(); } }
  document.addEventListener('visibilitychange', vis);
  var relogio = setInterval(function () { rodape(); if (M && Date.now() - Date.parse(M.at) > 75 * 60000) carregar(); }, 60000);
  gcv.addEventListener('webglcontextlost', function (e) { e.preventDefault(); vivo = false; if (O.perdeu) O.perdeu(); });

  medir(); base();
  fetch('/data/mundo-110m.json').then(function (r) { return r.json(); }).then(function (m) { depois(function () { if (vivo) terra(m); }); }).catch(function () { /* o globo segue sem contorno */ });
  carregar(); legenda(); pede();
  if (O.info) O.info(CAM[cam][6] + SO);
  if (O.zoom) O.zoom(zAlvo, ZMIN, ZMAX);

  return {
    tem: function (c) { return !!CAM[c]; },
    estado: function () { return { z: z, mexendo: mexendo, movendo: movendo, voo: voo, fimMov: fimMov, est: ESTS.length, det: DET ? [DET.lonA, DET.latT, DET.sl, DET.sa] : null, vis: uVis.length, ver: M && M.ver, gd: gd, gq: gq, soft: SOFT, rend: REND, px: [gcv.width, gcv.height] }; },
    camada: function (c) { if (!CAM[c]) return false; if (c !== cam) { cam = c; P = null; campo(); sujo = true; pede(); } if (O.info) O.info(CAM[cam][6] + SO); return true; },
    zoom: function (k) { fling = null; zoomPara(zAlvo * k); },
    lugar: function (l) {
      L0 = l || null;
      if (L0) { var a0 = lon0, b0 = lat0, a1 = L0.lon, b1 = Math.max(-60, Math.min(60, L0.lat)), t0 = performance.now(); if (a1 - a0 > 180) a0 += 360; if (a0 - a1 > 180) a0 -= 360;
        (function passo() { var t = Math.min(1, (performance.now() - t0) / 700), s = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; lon0 = a0 + (a1 - a0) * s; lat0 = b0 + (b1 - b0) * s; sujo = true; voo = t < 1; pede(); if (t < 1) requestAnimationFrame(passo); else { fimMov = true; if (zAlvo < 2) zoomPara(2); } })(); }
      sujo = true; pede();
    },
    mostrar: function (s) { wrap.hidden = !s; if (s) { visivel = !document.hidden; W = 0; medir(); sujo = true; pede(); } else { visivel = false; } },
    parar: function () { vivo = false; cancelAnimationFrame(raf); clearInterval(relogio); if (ro) ro.disconnect(); if (io) io.disconnect(); document.removeEventListener('visibilitychange', vis); window.removeEventListener('scroll', rolagem); wrap.remove(); }
  };
}

const CSS = '.gt{position:absolute;inset:0;overflow:hidden;background:radial-gradient(ellipse at 50% 45%,#0f1b30 0%,#070b14 70%)}.gt[hidden]{display:none}' +
  '.gt-c{position:absolute;inset:0;width:100%;height:100%}.gt-tr{pointer-events:none}.gt-ov{touch-action:none;cursor:grab;-webkit-tap-highlight-color:transparent}.gt-ov:active{cursor:grabbing}' +
  '.gt-leg{position:absolute;left:12px;bottom:12px;display:grid;grid-template-columns:1fr 1fr;gap:4px 8px;width:min(220px,46%);padding:8px 10px;border-radius:12px;background:rgba(8,12,20,.72);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);color:#dbe4f0;font-size:11.5px;font-weight:600;pointer-events:none}' +
  '.gt-leg i{grid-column:1/3;height:8px;border-radius:4px}.gt-leg span:last-child{text-align:right}' +
  '.gt-est{position:absolute;right:12px;bottom:12px;padding:6px 10px;border-radius:999px;background:rgba(8,12,20,.72);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);color:#c5d0de;font-size:11.5px;font-weight:600;pointer-events:none;max-width:48%;text-align:right}' +
  '.gt-card{position:absolute;left:12px;top:12px;width:min(260px,calc(100% - 90px));padding:12px 14px;border-radius:14px;background:rgba(8,12,20,.86);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);color:#fff;font-size:13px;box-shadow:0 12px 32px -12px rgba(0,0,0,.7);animation:gtin .18s ease-out}.gt-card[hidden]{display:none}' +
  '@keyframes gtin{from{opacity:0;transform:translateY(-4px)}}' +
  '.gt-ch{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}.gt-ch b{font-size:14px;line-height:1.3}' +
  '.gt-x{flex:none;width:28px;height:28px;margin:-6px -8px 0 0;border:0;border-radius:8px;background:transparent;color:#c5d0de;font-size:20px;line-height:1;cursor:pointer}.gt-x:hover{background:rgba(255,255,255,.1);color:#fff}' +
  '.gt-cs{margin:2px 0 8px;color:#9fb0c4;font-size:11.5px}' +
  '.gt-card dl{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;margin:0}.gt-card dt{color:#9fb0c4}.gt-card dd{margin:0;font-weight:600;text-align:right}' +
  '@media (max-width:600px){.gt-leg{width:min(190px,52%)}.gt-est{font-size:11px}}';

const JS = GT.toString();
const VERSAO = require('crypto').createHash('sha1').update(JS + CSS).digest('hex').slice(0, 10);

module.exports = { JS, CSS, VERSAO, GT };
