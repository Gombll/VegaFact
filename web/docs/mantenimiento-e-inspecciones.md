# Mantenimiento e inspecciones

En **Mantenimiento**, Administrador o Técnico programa órdenes de trabajo por botella y registra su resultado: inspección visual, prueba hidrostática, prueba de válvulas, prueba de fugas, reparación o recarga.

## Fechas de control

Cada botella tiene dos fechas independientes:

- **Próxima prueba hidrostática.** Se indica al registrar la botella. Solo la cambia una prueba hidrostática aprobada, que también registra la fecha de la última prueba. Una inspección visual o una recarga ya no mueven este vencimiento.
- **Próxima inspección periódica.** Es opcional y la puede fijar cualquier trabajo técnico.

La pestaña **Vencimientos** y el aviso del Resumen muestran los controles vencidos y los que vencen en los próximos 30 días. Las botellas retiradas de servicio no aparecen.

## Resultado del trabajo

Cada tipo de trabajo tiene una lista de verificación. Cada punto se marca como Conforme, No conforme o No aplica; **Marcar todo conforme** agiliza el caso habitual. El servidor exige que el resultado sea coherente: un punto no conforme obliga a rechazar, y un rechazo debe identificar el punto que lo motiva.

La prueba hidrostática registra la presión de prueba (bar) y la expansión permanente como porcentaje de la expansión total. No puede aprobarse con una expansión permanente superior al 10 %. Ajusta este límite si la norma aplicable a tus cilindros indica otro.

Al rechazar, se elige el destino de la botella:

- **Reparar.** La botella queda Dañada. Solo admite reparación o inspección, nunca recarga.
- **Retirar de servicio.** El estado es definitivo. La base de datos impide que la botella vuelva a operar.

Una aprobación deja el envase vacío, salvo la recarga, que lo deja disponible. No se puede programar ni aprobar una recarga con la prueba hidrostática vencida.

## Historial

La ficha de cada botella muestra el historial técnico (trabajo, fecha, técnico, resultado y destino) junto con los movimientos. Las órdenes cerradas conservan la lista de verificación, las mediciones y la fecha de cierre.

Las órdenes anteriores a esta versión no tienen lista de verificación. La migración `0011` toma como última prueba la fecha de la prueba hidrostática aprobada más reciente de cada botella.

La orden de trabajo y el informe técnico en PDF, y las etiquetas QR, se describen en `etiquetas-qr.md`.
