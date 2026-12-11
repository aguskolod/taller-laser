# Taller Láser

Editor web para diseñar piezas de corte y grabado láser (trofeos, medallas, llaveros, placas) y bajar los archivos
listos para la máquina.

**Probalo:** https://aguskolod.github.io/taller-laser/

- Plantillas por tipo, formas, texto convertido a curvas e imágenes vectorizadas.
- Capas con material propio (MDF negro, madera, acrílico…), todo en una capa o en varias.
- Vista **Plancha**: acomoda las piezas por su forma real para gastar menos material, con copias y "llenar la plancha".
- Descarga SVG y DXF R12 por material, con capas por color (rojo = corte, negro = grabado, azul = línea) para RDWorks o LightBurn.

Funciona sin instalar nada: también se puede bajar el repo y abrir `app/index.html` con doble clic.
Por terminal: `node tools/generar.js "Copa con cinta" salida/ llenar=1`.

Fuentes con licencia OFL (ver `fonts/LICENCIAS.md`).
