# Arma ../index.html a partir de src.html, con la tipografía adentro. Uso: python3 build.py
import base64, pathlib
d = pathlib.Path(__file__).parent
fuente = base64.b64encode((d / "archivo.woff2").read_bytes()).decode()
(d.parent / "index.html").write_text((d / "src.html").read_text(encoding="utf-8").replace("__FONT__", fuente), encoding="utf-8")
