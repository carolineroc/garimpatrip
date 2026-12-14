# GarimpaTrip: apaga os arquivos de backup das etapas (.bak_etapa* e .removido_etapa*)
# Coloque este arquivo na pasta raiz do projeto e rode: python apagar_backups.py
import os, re
raiz = os.path.dirname(os.path.abspath(__file__))
padrao = re.compile(r"\.(bak_etapa|removido_etapa)\w*$")
achados = []
for pasta, subpastas, arquivos in os.walk(raiz):
    subpastas[:] = [d for d in subpastas if d not in ("node_modules", ".git", ".next")]
    achados += [os.path.join(pasta, a) for a in arquivos if padrao.search(a)]
for f in sorted(achados):
    print("  ", os.path.relpath(f, raiz))
print(f"\n{len(achados)} arquivos de backup encontrados.")
if achados and input("Apagar todos? (s/n) ").strip().lower() == "s":
    for f in achados:
        os.remove(f)
        print("APAGADO", os.path.relpath(f, raiz))
    print(f"\nPronto: {len(achados)} arquivos apagados.")
else:
    print("Nada foi apagado.")
