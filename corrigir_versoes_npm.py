#!/usr/bin/env python3
"""GarimpaTrip | corrige as versões do package.json que quebraram o deploy na Vercel.

A R0 fixou versões exatas, e duas delas não funcionam:
- typescript 5.9.0 não existe no npm (a versão instalada é a 5.9.3);
- @types/node 22.0.0 é antiga demais para o vitest (a instalada é a 22.20.5).
Também acerta @types/react-dom para 19.3.0, que é a versão instalada.

Como usar: na pasta raiz do projeto, rode  python corrigir_versoes_npm.py
Depois rode  npm install  para atualizar o package-lock.json.
Pode rodar mais de uma vez.
"""
import json
import sys
from collections import OrderedDict
from pathlib import Path

CORRECOES = {"typescript": "5.9.3", "@types/node": "22.20.5", "@types/react-dom": "19.3.0"}

arq = Path("package.json")
if not arq.exists():
    sys.exit("Rode na pasta raiz do GarimpaTrip (onde fica o package.json).")
dados = json.loads(arq.read_text(encoding="utf-8"), object_pairs_hook=OrderedDict)
dev = dados.setdefault("devDependencies", OrderedDict())
mudou = []
for pacote, versao in CORRECOES.items():
    if dev.get(pacote) != versao:
        mudou.append(f"{pacote}: {dev.get(pacote)} -> {versao}")
        dev[pacote] = versao
if mudou:
    arq.write_text(json.dumps(dados, indent=2, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print("\n  ALTERADO   package.json")
    for m in mudou:
        print("             ", m)
else:
    print("\n  sem mudança package.json (já estava corrigido)")
print("\nAgora rode: npm install")
