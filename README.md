# Cronista

Administrador de personaje para campañas largas. Guarda todo en tu equipo, funciona sin conexión y no depende de ninguna IA.

**El código no contiene datos de campaña.** El personaje entra por un archivo aparte y queda en tu equipo.

## Publicación

`docs/` es la app compilada y es lo que muestra GitHub Pages (Settings, Pages, rama `main`, carpeta `/docs`). Para actualizarla: `npm run publicar`, confirmar y subir. La app avisa que hay una versión nueva y los datos no cambian.

**No subas a este repositorio el archivo del personaje ni las copias de seguridad:** es público.

## Sincronizar con Supabase

1. Creá un proyecto en supabase.com.
2. En SQL Editor, pegá todo `servidor/supabase.sql` y ejecutalo. Tiene que responder "Listo: las tablas de Cronista están creadas".
3. En Authentication, Users, creá tu usuario con "Auto Confirm User" marcado.
4. En Authentication, Sign In / Providers, apagá "Allow new users to sign up".
5. En la app, tocá el estado de arriba a la derecha y cargá la dirección del proyecto, la clave `sb_publishable_…`, tu correo y tu contraseña.
6. Para el celular, usá "Copiar enlace para otro equipo".

La clave `sb_secret_…` no se usa nunca: la app la rechaza. La contraseña no se guarda; queda una sesión que podés cerrar cuando quieras.

**Qué garantiza la base:** cada fila es de un usuario y solo él la ve. La app puede leer y agregar, pero no modificar ni borrar.

**Si el proyecto se pausa** por falta de uso, la app sigue funcionando y sube lo pendiente cuando lo reactives desde el panel.

## Modificar el código

Necesita Node 22.18 o más nuevo.

```
npm install
npm run probar      # pruebas automáticas
npm run tipos       # revisión de tipos
npm run construir   # genera sitio/ y suelta/Cronista.html
npm run servir      # http://localhost:4173
```

## Cómo está armada

| Carpeta | Qué hay |
| --- | --- |
| `src/nucleo` | Motor: decimales, registro de eventos, reglas, dados, importación, copias y sincronización. No sabe nada de pantallas |
| `src/datos` | Almacenamiento local (IndexedDB), migraciones de esquema y adaptador de Supabase |
| `servidor` | Tablas y reglas de acceso para Supabase |
| `src/ui` | Pantallas |
| `pruebas` | Pruebas del motor |
| `publico` | Página, íconos y tipografías |

El estado nunca se guarda: se calcula a partir de una lista de eventos que solo crece. De ahí salen deshacer, versiones anteriores, volver a un momento y unir dos equipos.

- **Crear, fijar:** cada edición recuerda qué versión tenía a la vista. Si dos equipos cambian lo mismo sin verse, queda un conflicto con los dos valores.
- **Mover:** gastos y recuperaciones. Se suman desde cualquier equipo, una sola vez.
- **Lectura:** saldo medido. Reemplaza al anterior y anota qué movimientos ya incluye.
- **Anular:** deshace sin borrar.

`src/nucleo/sincronizar.ts` define el contrato que debe cumplir un servicio (`subir` y `bajar`). Cambiar de proveedor es escribir otro adaptador de esas dos funciones.

## Técnicas y acciones

Cualquier ficha del Códice con el dato `ejecucion` aparece en combate: no hay una lista de acciones en el código. `src/nucleo/esquema.ts` describe cada dato, y de ahí salen el editor, la validación al importar, la guía y el JSON Schema que se descargan desde Datos.

El motor (`src/nucleo/ejecucion.ts`) calcula potencia, costes, descuentos y combinaciones. Lo que no tiene una configuración adjudicada ni una regla queda pendiente. Las fórmulas pasan por un intérprete propio que solo conoce números, funciones y variables autorizadas.

## Energía, tiempo e investigación

Una reserva puede tener máximo (`maximo`) y una parte que no se gasta (`protegida_u`, incluida en el total). `src/nucleo/tiempo.ts` calcula cada tramo de tiempo con lo que está encendido, no acumula por encima del máximo y frena antes de tocar lo protegido. Un recurso con `recarga` se paga al empezar y vuelve cuando se cumple su tiempo.

`proyectos.ts` maneja investigaciones paralelas con gasto conjunto. `pruebas.ts` fija la CD y el modificador antes de los dados. Lo que ocurre sin precio confirmado queda por liquidar.

Un paquete puede traer `clave` (se aplica una sola vez), `confirmar` (no se marca solo), `conjunto` (entra completo o no entra) y `si_difiere: "conservar"`.

## Bloque de cambios

La app incorpora texto del DM con este formato, siempre con vista previa. Desde Datos podés copiar las instrucciones para el DM.

```json
{"formato": "cronista/cambios", "version": 1, "titulo": "Escena 12", "cambios": [
  {"op": "mover", "recurso": "recursos.energia", "delta": -120, "ref": "e12-1", "motivo": "Gasto de la escena"},
  {"op": "lectura", "recurso": "recursos.puntos", "valor": 1234.5},
  {"op": "fijar", "id": "capacidad.ejemplo", "campo": "estado", "valor": "reproducible"},
  {"op": "crear", "id": "capacidad.nueva", "tipo": "capacidad", "nombre": "Nueva", "campos": {"coste_inicial_u": null}}
]}
```

## Licencias

Tipografías Cardo y Fira Sans, licencia SIL Open Font (textos en `publico/letras`). React, licencia MIT.
