#!/usr/bin/env bash
# Publica o último commit (HEAD) no VPS. Só o que está commitado vai; alterações locais não.
# Uso: bash deploy/publicar.sh
set -euo pipefail
cd "$(dirname "$0")/.."

SERVIDOR=root@187.41.119.39
CHAVE="$HOME/.ssh/id_ed25519_uaicesamba"
SSH="ssh -i $CHAVE -o BatchMode=yes"
DESTINO=/opt/tempo-e-chuva

echo "Publicando $(git log -1 --format='%h %s')"
$SSH "$SERVIDOR" "mkdir -p $DESTINO/novo $DESTINO/dados/{avisos,push,central,visitas,geoip,licitacoes}"
git -c core.autocrlf=false archive --format=tar HEAD | $SSH "$SERVIDOR" "rm -rf $DESTINO/novo && mkdir -p $DESTINO/novo && tar -x -C $DESTINO/novo"

$SSH "$SERVIDOR" bash -s <<EOF
set -euo pipefail
cd $DESTINO
rm -rf antigo
[ -d app ] && mv app antigo
mv novo app
echo "$(git rev-parse --short HEAD)" > app/VERSAO
chown -R 1000:1000 app dados
chmod 700 dados/push dados/central
docker compose -f app/deploy/docker-compose.yml up -d --force-recreate
EOF
echo "Pronto."
