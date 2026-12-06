# Mai Docs

Editores ligeros de **documentos**, **hojas de cálculo** y **presentaciones** que corren completamente en el navegador. Es una PWA instalable que funciona sin conexión y guarda todo localmente. No tiene servidor ni cuentas.

Lightweight **documents**, **spreadsheets** and **presentations** editors that run entirely in the browser. It is an installable PWA that works offline and stores everything locally. No server, no accounts.

## Funciones

- **Documentos**: imágenes con alineación, texto alrededor, pie y texto alternativo; gráficos copiados desde una hoja; formato de texto (fuente, tamaño, color, resaltado, superíndice, subíndice), copiar formato, estilos Título, Subtítulo y títulos 1–4, interlineado y espacio entre párrafos, sangría de primera línea, comillas tipográficas, caracteres especiales, modo lectura, listas, listas de tareas, sangría, alineación, enlaces, tablas (combinar celdas, encabezados, color de celda, grosor y color de bordes, igualar columnas), esquema del documento en un panel lateral, índice insertable (con enlaces en `.docx`), encabezado y pie de página con número de página (al imprimir en Chrome/Edge y en `.docx`), notas al pie (notas reales en `.docx`, al final del documento en pantalla, impresión, `.md` y `.html`), imágenes (pegar o arrastrar, redimensionar), citas, código, tamaño de página y márgenes, buscar y reemplazar, conteo de palabras. Importa `.docx`, `.doc` (Word 97-2003: texto, títulos, listas, tablas, negrita y cursiva), `.html` y `.txt` (los `.md` se abren en el editor Markdown; un Markdown se convierte en documento con Archivo → Convertir en documento); exporta `.docx`, `.md`, `.html`, `.txt` y PDF real con texto seleccionable (Archivo → Descargar PDF); también PDF al imprimir.
- **Hojas de cálculo**: gráficos (columnas, barras, líneas, área, torta, anillo, dispersión; apilados) que se actualizan con los datos y se exportan como gráficos nativos de Excel, imágenes flotantes y dentro de celdas, varias hojas, ~400 funciones escritas como en Google Sheets según el idioma de la app (en español `=SUMA(A1:A3;5)*1,5`, `=BUSCARV(A2;Hoja2!A:B;2;FALSO)`; en inglés `=SUM(A1:A3,5)*1.5`; los nombres se aceptan en ambos idiomas y las fórmulas mal escritas muestran `#ERROR!`), al escribir una fórmula, cada referencia se colorea igual en el texto y en la cuadrícula, hay sugerencias de funciones (con su descripción) y de hojas, y una tarjeta de ayuda con la firma, el argumento actual, un ejemplo y la explicación de cada argumento para las 375 funciones (en español o inglés; F1 la oculta), Enter cierra los paréntesis y comillas que falten, referencias entre hojas, F4 para alternar referencias absolutas (`A1` → `$A$1` → `A$1` → `$A1`), buscar y reemplazar (en una hoja o en todas), ocultar filas y columnas, pegado especial (solo valores, solo formato, solo fórmulas, transpuesto), limpieza de datos (quitar duplicados, dividir texto en columnas, recortar espacios), validación de datos como Google Sheets (desplegables con chips de color, casillas de verificación, números, fechas, texto, fórmula personalizada; advertencia o rechazo; se conserva en `.xlsx`), formato condicional como Google Sheets (color único por condición —números, texto, vacío, fechas, fórmula— y escalas de 2 o 3 colores, con prioridad; se conserva en `.xlsx`), zoom de la cuadrícula (50–200 %, Ctrl+rueda), imprimir o guardar como PDF (hoja, selección o libro; tamaño, orientación, ajustar al ancho o a la página, cuadrícula, filas inmovilizadas repetidas), recálculo incremental, formato de celda (fuente, colores, bordes, alineación, ajuste de texto), formatos numéricos (moneda, %, fecha…), combinar celdas, inmovilizar filas y columnas, ordenar, autofiltro, rellenar arrastrando, copiar y pegar con Excel/Google Sheets, deshacer/rehacer. Importa y exporta `.xlsx` y `.csv`; importa `.xls` (Excel 97-2003: valores, fórmulas, formatos de número, celdas combinadas); descarga PDF real con texto seleccionable desde el diálogo de impresión.
- **PDF**: abre PDF en la biblioteca (con miniatura) con una barra al estilo del visor de Edge: panel de índice y miniaturas, número de página editable, zoom y ajuste al ancho o a la página, vista de 1 o 2 páginas continua o página a página, girar todas las páginas o una (se guarda en la descarga), pantalla completa, buscar e imprimir. Anotar: resaltar, dibujar, borrador, cuadro de texto, notas, firma dibujada o escrita y rellenar formularios. Leer en voz alta (voces del sistema, párrafo a párrafo) y traducir la selección o la página con Gemini (con tu API key). El original no se modifica y las anotaciones se guardan aparte; se descarga el PDF con anotaciones, giros y campos rellenos (o el original). Funciona sin conexión (salvo traducir).
- **Asistente IA (Gemini)**: con tu propia API key de Google AI Studio (Ajustes → Asistente IA; se guarda solo en este navegador), un panel lateral en los tres editores responde sobre el archivo abierto, explica cómo usar la app y propone cambios — reescribir, resumir, traducir o insertar texto en documentos; escribir celdas y fórmulas, dar formato, formato condicional, ordenar o inmovilizar en hojas; crear y editar diapositivas y notas en presentaciones — que se ven antes de aplicarlos y se aplican al aceptar como un solo paso de deshacer. Acciones rápidas sobre la selección, conversaciones guardadas por archivo (fuera de las copias de seguridad). Sin key, sin conexión o con la cuota agotada la app funciona igual.
- **Presentaciones**: diapositivas con layouts (título, título y contenido, sección, dos columnas…), cajas de texto enriquecido, 15 formas, imágenes, tablas (combinar celdas, encabezado, bandas), gráficos (desde una hoja o con datos propios), video y audio locales (hasta 50 MB), íconos de Lucide; mover, redimensionar y rotar con guías de alineación, alinear y distribuir; 8 temas con colores y fuentes editables, 16:9 o 4:3; transiciones (desvanecer, empujar, barrido, cubrir, zoom) y animaciones de entrada, énfasis (pulso, girar, balancear, parpadear), salida y trayectorias (línea, arco) por clic, con la anterior o después de la anterior; notas del orador; regla, cuadrícula (con ajuste) y guías que se arrastran desde la regla; copiar formato; buscar y reemplazar en todas las diapositivas (Ctrl+F / Ctrl+H); recorte visual de imágenes (doble clic) y ajustes de transparencia, brillo y contraste; secciones (contraíbles en la tira) y clasificador de diapositivas (Ver → Clasificador) para reordenar diapositivas y secciones arrastrando; agrupar y desagrupar (Ctrl+G / Ctrl+Shift+G); líneas, flechas y conectores rectos, en ángulo y curvos que se pegan a las formas y las siguen al moverlas; modo presentación en pantalla completa con vista de orador en otra ventana (notas, temporizador, siguiente diapositiva). Importa y exporta `.pptx` (tema, patrones y diseños, tablas, gráficos nativos, multimedia, animaciones, secciones, recortes y ajustes de imagen, grupos y conectores); importa `.ppt` (PowerPoint 97-2003: textos de cada diapositiva); PDF al imprimir o descargado (una página por diapositiva); imágenes PNG (la diapositiva actual o todas en un `.zip`) y notas del orador en `.txt`.
- Plantillas al crear (Nuevo archivo → Desde una plantilla): informe, carta, currículum, acta; presupuesto, lista de tareas, horario; propuesta, informe de resultados, pitch.
- Historial de versiones en los tres editores (Archivo → Historial de versiones): versiones automáticas al abrir y cada 10 minutos de edición, versiones con nombre, vista previa y restaurar.
- Biblioteca local con autoguardado (IndexedDB) que funciona como un explorador de archivos:
  - carpetas anidadas con ruta de migas, vista de lista (columnas ordenables) o cuadrícula (con miniatura de las presentaciones);
  - selección múltiple, arrastrar para mover, "Mover a…", menú con clic derecho y atajos de teclado;
  - búsqueda en toda la biblioteca y papelera (una carpeta va y vuelve entera);
  - botón "Nuevo archivo" para documento, hoja, presentación o carpeta;
  - descarga en formato de Office (.docx, .xlsx, .pptx): un archivo suelto, una carpeta como `.zip` con su nombre, o varios elementos en un `.zip`;
  - copia de seguridad en `.zip` que conserva las carpetas.
  - cualquier otro archivo de texto (`.sql`, `.php`, `.ini`, sin extensión…) se abre como texto plano. En Chromium también abre y guarda archivos del disco (Ctrl+S escribe sobre el `.docx`/`.xlsx`/`.pptx` original).
- Menú con clic derecho (o pulsación larga) en documentos y presentaciones, con las acciones del elemento: tabla, imagen, gráfico, texto. En documentos, Ctrl+clic derecho abre el menú del navegador con la corrección ortográfica.
- **Markdown**: editor propio para `.md` que guarda el texto tal cual lo escribes. Editor con resaltado, vista previa al lado con desplazamiento sincronizado (o solo editor / solo vista previa), barra de formato y atajos, listas que continúan con Enter, tablas, imágenes pegadas o arrastradas, código con colores, HTML incrustado saneado, esquema de títulos, buscar y reemplazar. Ctrl+S escribe sobre el `.md` original; exporta a `.md` (un `.zip` con `images/` si tiene imágenes), página web, Word y PDF (imprimir). Convertir en documento, plantillas (README, notas de reunión, diario), historial de versiones, asistente IA y su sección de ayuda.
- Ayuda según lo que tienes abierto: en cada editor, el botón «?» o Ctrl+/ abre un panel con las tareas («cómo hacer») y los atajos de ese editor, con buscador; la página Ayuda tiene una pestaña por sección (biblioteca, documentos, hojas, presentaciones, PDF).
- Interfaz en español o inglés según el idioma del sistema, con selector manual. Tema claro, oscuro o del sistema, que se cambia con un botón en la barra superior.
- Avisa cuando se pierde la conexión y cuando vuelve.

Navegadores soportados: Chrome, Edge y Firefox (Safari no se soporta).

Limitaciones: sin colaboración en tiempo real, sin paginación tipo Word; al importar `.docx` se pierden encabezados/pies de página y estilos complejos; al importar `.xlsx` se pierden validaciones y formato condicional, y los gráficos con opciones avanzadas se simplifican. Al importar `.pptx`, las formas del patrón se copian a cada diapositiva, los grupos se separan, SmartArt y ecuaciones quedan como su dibujo de respaldo, las formas predefinidas poco comunes se dibujan como rectángulo y las animaciones se reproducen de forma aproximada (se conservan al exportar mientras no se cambien).

## Stack

SvelteKit 3 (SPA estática) · Svelte 5 · TypeScript · Tailwind v4 · Vite · Bun · Tiptap v3 · exceljs · docx · mammoth · formulajs · numfmt · papaparse · Chart.js · Lucide.

## Desarrollo

Requiere [Bun](https://bun.sh) 1.4.4.

```sh
bun install
bun run dev      # servidor de desarrollo (http://localhost:5173)
bun run check    # svelte-check (0 errores, 0 advertencias)
bun test         # tests
bun run build    # sitio estático en build/
```

En Git Bash, para compilar con la base de GitHub Pages: `MSYS_NO_PATHCONV=1 BASE_PATH=/mai-docs bun run build`.

## Deploy

Sitio: https://fs-frost.github.io/mai-docs/ — repo https://github.com/FS-Frost/mai-docs.

Cada push a `main` corre `.github/workflows/main.yml`: chequeo de tipos, tests, build con `BASE_PATH=/<repo>` y publicación de `build/` en la rama `gh-pages`. En GitHub, Settings → Pages debe servir desde la rama `gh-pages`.

## Licencia

MIT.
