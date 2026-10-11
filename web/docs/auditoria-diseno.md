# Revisión de diseño de VegaFact

Fecha: 27 de septiembre de 2026. Criterio: apple-design.

## Alcance

Revisión del shell, estilos compartidos, acceso local, botones, formularios y navegación móvil. No es una auditoría de seguridad ni una validación exhaustiva de cada módulo operativo.

## Hallazgos y cambios

- Jerarquía y superficies: tarjetas con bordes y sombras compartidos, más espacio interior, títulos adaptables y números tabulares destacados. Se conserva la identidad azul.
- Lectura: tipografía del sistema, textos secundarios con más contraste y estados con etiquetas y color. Se eliminan las importaciones de Google Fonts del layout.
- Controles: botones principales y campos más amplios, filtros agrupados, foco visible y respuesta inmediata al pulsar sin escalar filas completas.
- Navegación: cabecera fija translúcida, enlace para saltar al contenido, sección activa anunciada y nombres accesibles para navegación y cierre de sesión.
- Error móvil corregido: Sidebar descartaba className al renderizar el panel móvil y escondía su cierre. Ahora conserva los estilos de VegaFact y presenta un botón Cerrar.
- Acceso: superficie y espaciado refinados, acción principal a todo el ancho. Durante la comprobación inicial solo se ofrece reintentar si ocurre un error; el formulario anuncia el estado ocupado.
- Preferencias: movimiento reducido conservado, alternativas sólidas a la transparencia y bordes reforzados para contraste aumentado.

## Validación y límites

Se verificó una muestra temporal con componentes compartidos y datos ficticios en escritorio y a 390 px de ancho: sin desbordamiento horizontal, métricas en dos columnas, acciones adaptables y apertura del menú móvil y presencia de su botón de cierre. La muestra se retiró del código después de comprobarla. Las capturas son de esa muestra, no de una sesión empresarial.

El servidor local responde, pero /api/state devuelve 503 por un error de PostgreSQL. Queda pendiente revisar las pantallas autenticadas, tablas con contenido real, el acceso y los flujos operativos en una sesión funcional. No se modificó la base de datos para esta revisión.

Comprobaciones estáticas: TypeScript, oxlint y build de producción. Los estilos siguen incluyendo reglas históricas y ajustes específicos por módulo; su consolidación completa queda para una revisión posterior.

## Continuación: glassmorphism y página 404

Fecha: 4 de octubre de 2026. Se extendió la dirección azul existente con un fondo frío en capas, tarjetas translúcidas, reflejos claros y desenfoque moderado. La navegación conserva el azul profundo; los botones principales usan cobalto. Las tablas y los campos mantienen fondos más sólidos para proteger la lectura. La hoja [glass.css](../app/glass.css) comparte los materiales, radios, colores, sombras y ajustes para pantallas pequeñas. Incluye alternativas sin desenfoque para transparencia reducida y alto contraste.

Se añadió una página 404 en español, accesible por teclado y adaptable a móvil, con un gráfico de brújula de vidrio y enlaces al inicio. Una visita a `/ruta-inexistente-glass-check` respondió HTTP 404; se capturaron las vistas de escritorio y móvil. Se inspeccionó también a 390 px una muestra temporal construida con los componentes compartidos: métricas en dos columnas, formulario legible y panel de navegación móvil operable. La muestra se eliminó al concluir la captura.

TypeScript, oxlint y la compilación de producción habían pasado antes de la última corrección editorial del titular 404. El cambio final solo integra “Error 404” en el encabezado. La compilación de base de datos local permanece desconectada: `/api/state` devuelve 503 por PostgreSQL, por lo que no se pudieron inspeccionar pantallas autenticadas con datos empresariales. No se cambió la base de datos.

El archivo de Figma [VegaFact · Glass workspace](https://www.figma.com/design/nuRs39V1TgO11c8eFk4NJB) contiene 29 vistas nativas editables, fundamentos y componentes propios. Su auditoría final está pendiente: el plan Starter agotó la cuota MCP tras crear las pantallas. En el manifiesto [figma-glass-screens.json](figma-glass-screens.json) constan los problemas por corregir: contraste de la selección en navegación, pie de la barra lateral fuera del marco y verificación de límites, edición y enlaces entre prototipos. La tipografía del archivo usa Geist; la web usa fuentes nativas de cada sistema.

## Continuación: tema oscuro y variables de color

Fecha: 4 de octubre de 2026. Se definieron tokens semánticos `--vf-*` para fondo, texto, navegación, superficies, controles, bordes, foco, estados, gráficos, vidrio, sombras y superposiciones. El tema claro y el oscuro usan los mismos componentes y cambian los valores en `:root` y `.dark`; las variables shadcn, sidebar y gráficos apuntan a esos tokens. Los estilos de aplicación consumen los tokens para evitar colores fijos en vistas nuevas y existentes. Los únicos colores directos restantes pertenecen a la paleta central y al modo de impresión.

El selector Sistema / Claro / Oscuro está disponible en el acceso, la aplicación, invitaciones, plataforma y página 404. La preferencia se guarda en el navegador, se aplica antes del primer render y sigue cambios del sistema cuando se elige Sistema. Se validaron visualmente el acceso y el 404 en oscuro y la persistencia entre rutas; no se pudo inspeccionar el tablero autenticado sin iniciar sesión. TypeScript, oxlint y el build de producción pasan.
