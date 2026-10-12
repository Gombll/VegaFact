# Etiquetas QR y escaneo

## Imprimir etiquetas

En **Botellas**, Administrador, Técnico, Almacenero o Contador pulsa **Imprimir etiquetas** para obtener un PDF con una etiqueta por cada botella visible: hasta 240, y los filtros y la búsqueda limitan la lista. La ficha de cada botella tiene **Imprimir etiqueta QR** para una sola.

El formato es una hoja A4 de 3 × 8 etiquetas de 70 × 37 mm, una medida habitual de etiquetas adhesivas. Imprime al 100 %, sin «ajustar a la página». Cada etiqueta lleva el QR, el código grande, el gas, la capacidad, la serie, la empresa y el propietario cuando no es la empresa.

El QR contiene **solo el código de la botella**, sin enlaces ni datos que cambien. Una etiqueta sigue siendo válida después de una prueba, una recarga o un cambio de ubicación. Para exteriores o cilindros que se manipulan mucho, usa etiquetas de poliéster o con laminado.

## Escanear

El botón de escaneo, el icono junto a la búsqueda, aparece en todas las páginas con lista. Al leer una etiqueta, filtra la página por ese código: en Botellas deja la fila de la botella, y en Alquileres, Entregas, Devoluciones o Mantenimiento sus operaciones.

Dentro de los formularios:

- **Nuevo alquiler.** Escanear marca la botella en la lista de disponibles. Puedes escanear varias seguidas.
- **Nueva orden técnica.** Escanear selecciona la botella si admite trabajo técnico. Una retirada de servicio, o en un estado no apto, se rechaza con un aviso.

La lectura usa la cámara trasera del móvil. Si el navegador tiene lector QR nativo (Chrome en Android y macOS) se usa ese; si no, uno incluido en la aplicación, que se descarga solo la primera vez. Funciona también con lectoras USB o Bluetooth que escriben como un teclado: el campo **Lectora o código manual** recibe el código y Enter lo confirma.

El navegador solo permite usar la cámara en conexiones seguras. En este equipo (`localhost`) funciona. Desde otro equipo de la red hará falta HTTPS (etapa de publicación); mientras tanto, usa una lectora o escribe el código.

## Orden de trabajo e informe técnico en PDF

En **Mantenimiento → Órdenes técnicas**, cada orden tiene un botón PDF:

- **Pendiente:** genera una *orden de trabajo* con la lista de verificación en casillas, espacios para la presión y la expansión, y el resultado y las firmas por completar a mano.
- **Completada:** genera el *informe técnico* con los puntos registrados, las mediciones, el resultado, el destino y las fechas siguientes.

Ambos llevan el QR de la botella. Se guardan como documentos inmutables: si generas una nueva versión, la anterior se conserva. Pueden verlos Administrador, Técnico, Almacenero y Contador; Vendedor no. El informe no muestra el costo del trabajo.
