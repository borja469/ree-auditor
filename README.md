# REE Auditor

Monorepo para auditar, conciliar y reconstruir liquidaciones REE `REGANECU` y `REGANECUQH` de Facturacion A1.

## Arquitectura

- `apps/api`: API NestJS + TypeScript + Prisma.
- `apps/web`: Frontend React + Vite.
- `apps/api/prisma`: esquema PostgreSQL con `ree_files`, `reganecu_records` y `reganecu_qh_records`.
- `samples`: ejemplos minimos A1 para pruebas.

El importador usa la metadata oficial desde el nombre del fichero:

```text
C2_reganecu_20260203_18XENERGYSTROMXZ
```

Interpretacion:

- `version`: `C2`
- `tipo_archivo`: `REGANECU`
- `fecha_liquidacion`: `2026-02-03`
- `sujeto_eic`: `18XENERGYSTROMXZ`

## Puesta en marcha

```powershell
npm.cmd install
Copy-Item .env.example .env
npm.cmd run docker:up
```

Servicios:

- Frontend: http://localhost:5173
- API: http://localhost:3000
- PostgreSQL: `localhost:5432`

## Desarrollo sin Docker

```powershell
npm.cmd install
Copy-Item .env.example .env
npm.cmd run db:generate
npm.cmd run db:push
npm.cmd run dev:api
npm.cmd run dev:web
```

Si ya existe una base con el modelo anterior, `prisma db push` puede avisar de perdida de datos porque el modelo se ha refactorizado a tablas A1. Para produccion conviene crear una migracion revisada antes de aplicar el cambio.

## Cliente OMIE SIOM2

El backend incluye conexion HTTPS mTLS para SIOM2 con certificados PKCS12 (`.p12` / `.pfx`), SOAP firmado XMLDSIG y consultas de descargas. La configuracion de entorno por instalacion se detalla mas abajo.

Variables soportadas:

```text
OMIE_ENV=PROD
OMIE_SIOM2_ENDPOINT=https://www.mercado.omie.es/jsiom/webServices/SIOMServiceRouter
OMIE_SIOM2_P12_PATH=/ruta/en/contenedor/certificado.p12
OMIE_SIOM2_P12_BASE64=
OMIE_SIOM2_P12_PASSPHRASE=
OMIE_SIOM2_REJECT_UNAUTHORIZED=true
OMIE_SIOM2_DNS_SERVERS=1.1.1.1,8.8.8.8
OMIE_SIOM2_TIMEOUT_MS=30000
```

Este ejemplo corresponde a PRO; DEV usa `OMIE_ENV=TEST` y las variables `OMIE_SIOM2_TEST_*` descritas en la seccion de entorno.

Usa `OMIE_SIOM2_P12_BASE64` si no quieres montar el certificado como fichero dentro del contenedor. No subas certificados reales al repositorio.

Ejemplos de ensamblado local de SOAP firmado:

```ts
const signedSoap = await omieSiom2Client.createSignedSoapRequest("ServicioConsultaDatosUsuario");
```

```ts
const signedSoap = await omieSiom2Client.createSignedSoapRequest(
  "ServicioAltaOfertasMD",
  "<MensajeOfertasMD>...</MensajeOfertasMD>"
);
```

## API principal

```bash
GET  /health
GET  /imports
GET  /imports/:id
POST /imports/reganecu

GET  /reganecu
GET  /reganecu/:id
GET  /reganecu-qh
GET  /reganecu-qh/:id

GET  /settlements/summary
GET  /settlements/hourly
GET  /settlements/qh
GET  /settlements/compare-versions
```

Filtros soportados: `fecha`, `version`, `brp`, `sujeto`, `segmento`, `codigoApunte`, `codigoPrecio`, `eicUpr`, `skip`, `take`.

Ejemplo:

```bash
curl -F "files=@samples/C1_reganecu_20241031_18XENERGYSTROMXZ.csv" -F "files=@samples/C1_reganecuQH_20241031_18XENERGYSTROMXZ.csv" http://localhost:3000/imports/reganecu
curl "http://localhost:3000/settlements/summary?fecha=2024-10-31&version=C1"
```

La API soporta TXT, CSV y ZIP, detecta UTF-8/Latin1, delimitadores comunes, aplica `signo_importe` y `signo_magnitud`, calcula `importe_calculado_eur`, valida diferencias de importe y evita duplicados por hash de fichero y clave logica de registro.

## Entorno OMIE SIOM2 por instalacion

La API fija `OMIE_ENV=TEST` o `OMIE_ENV=PROD` al arrancar. `NODE_ENV` no elige el entorno OMIE. `GET /omie/environment` y las pantallas OMIE muestran el perfil efectivo en modo lectura; no existe una ruta para cambiarlo en caliente. Si `OMIE_ENV` falta o el perfil elegido no esta completo, SIOM2 bloquea la conexion y enumera las variables pendientes. Reinicie la API tras cambiar estas variables.

| Instalacion | Base de datos | Endpoint y certificado |
| --- | --- | --- |
| DEV | `DATABASE_URL` de DEV, separada de PRO | `OMIE_ENV=TEST`; `OMIE_SIOM2_TEST_ENDPOINT`, `OMIE_SIOM2_TEST_APPID`, `OMIE_SIOM2_TEST_AGENT_CODE`, `OMIE_SIOM2_TEST_P12_PATH` o `OMIE_SIOM2_TEST_P12_BASE64`, y `OMIE_SIOM2_TEST_P12_PASSPHRASE` |
| PRO (Windows/NSSM) | `DATABASE_URL` de PRO, separada de DEV | `OMIE_ENV=PROD`; `OMIE_SIOM2_ENDPOINT`, `OMIE_SIOM2_APPID`, `OMIE_SIOM2_AGENT_CODE`, `OMIE_SIOM2_P12_PATH` o `OMIE_SIOM2_P12_BASE64`, y `OMIE_SIOM2_P12_PASSPHRASE` |

DEV configura `OMIE_SIOM2_TEST_BASE_URL=https://www.pruebas3.omie.es/` y `OMIE_SIOM2_TEST_ENDPOINT=https://www.pruebas3.omie.es/jsiom/webServices/SIOMServiceRouter`. La ruta SOAP se ha conservado al cambiar de host; su funcionamiento en `pruebas3` queda pendiente de una prueba de conexion. El perfil TEST comprueba que el endpoint pertenezca a la base TEST.

Cada instalacion usa una sola base de datos Prisma; no necesita `OMIE_SIOM2_TEST_DATABASE_URL`. DEV y PRO deben apuntar a bases de datos o esquemas distintos para mantener separados datos y estados de descarga. El catalogo TEST se guarda bajo `data/test`; el catalogo y rutas de informes PROD conservan su configuracion actual. El agente HTTPS y el certificado se crean con el perfil fijado para esa instancia. Varias instancias de una misma instalacion deben recibir el mismo `OMIE_ENV`, endpoint, certificado y `DATABASE_URL`; el planificador reclama cada sesion de forma atomica para evitar duplicados.

La API resuelve el catálogo desde `DATA_DIR` (Docker DEV: `/app/data`) sin depender del directorio de trabajo: TEST usa `/app/data/test/omie-catalogo.json`, PROD usa `OMIE_CATALOGO_PATH` o el archivo raíz de `DATA_DIR`. `OMIE_SIOM2_TEST_CATALOG_PATH` permite una ruta TEST explícita. Las rutas relativas, si se usan fuera de Docker, se anclan en la raíz del repositorio. La caché de configuraciones individuales reside en `omie_siom2_catalog_configs`, separada por entorno y código, y conserva el cuerpo original y la fecha de obtención. Una copia marcada `verifiedInTest: false` no se considera configuración TEST validada. Si falta un código, solo se consulta `ServicioConsultaConfiguracionConsulta` para ese código; la generación completa exige `GET /omie/catalogo-consultas?regenerar=true`. Como la documentación local no establece una vigencia oficial para las definiciones individuales, no se les aplica caducidad automática. `GET /omie/catalogo-consultas/:codigo?regenerar=true` renueva expresamente solo ese código; una respuesta inválida conserva la última definición válida para diagnóstico, pero la operación queda bloqueada hasta que la renovación sea válida. Las instancias coordinan la obtención por código en PostgreSQL, sin mantener transacciones abiertas durante la red.

En Docker DEV se transmiten `OMIE_ENV` y las variables TEST desde `.env`. Como TEST usa el mismo PKCS#12, `OMIE_SIOM2_TEST_P12_PATH=/app/omie-siom2.p12` reutiliza el montaje de solo lectura existente; `OMIE_SIOM2_TEST_P12_PASSPHRASE` contiene la misma contrasena, sin copiar el certificado. La APPID del perfil se transmite literalmente en la cabecera HTTP `AppId` de cada peticion SIOM2. En PRO, configure las variables en el servicio Windows/NSSM. La automatizacion se activa por separado en OMIE > Descargas. La firma SOAP usa RSA-SHA256 y el digest SHA256, manteniendo la referencia al Body y la canonicalizacion XML existentes.

### Ventanas de publicación de precios MD e IDA

En OMIE > Descargas, el bloque **Esperar publicación** permite añadir consultas, elegir sesión (5603/5608), día anterior/mismo día/día siguiente y hora de Madrid. Pulsa **Guardar configuración de descargas** para persistir las reglas en `omie_automation_config.publication_rules`. Quitar una regla y guardar elimina esa espera. Las reglas guardadas se leen en cada ejecución de Descargas OMIE, manual o automática, incluso con automatismo pausado y al forzar. En rangos se comprueba la fecha hasta; D es la fecha solicitada, cuyo significado depende de la consulta. No se crean nuevas horas de ejecución ni se reinterpretan respuestas de OMIE.

La migración conserva como reglas iniciales: para el día de entrega D, 5202 a las 13:10 de D-1; 5603 sesión 01 a las 15:30 de D-1, sesión 02 a las 22:30 de D-1 y sesión 03 a las 10:30 de D. Son los horarios acordados con un margen de diez minutos, no una garantía de disponibilidad de OMIE. Las demás consultas, incluidas 5302 y 5608, requieren añadir su regla y completar la hora antes de guardar. El reloj usa `Europe/Madrid`, incluidos cambios de hora.

Antes de esa hora, el lote registra `ESPERANDO_PUBLICACION`, sin llamada a OMIE, sin marcar el día procesado y sin crear reintentos diferidos. La siguiente ejecución general o manual vuelve a comprobar la ventana. Una respuesta de OMIE posterior conserva su tratamiento actual de error o aviso. El panel del trabajo muestra las esperas y su hora de habilitación.

### Tiempos minimos SIOM2 (consulta 8101)

Cada despliegue debe configurar `OMIE_SIOM2_TEST_AGENT_CODE` o `OMIE_SIOM2_AGENT_CODE` con el `CodAgente` real de `ServicioConsultaDatosUsuario`. La huella SHA-256 del certificado X.509 utilizado por mTLS identifica el otro ambito; `AppId` no sustituye ninguna de las dos identidades. La API guarda la respuesta SOAP original de 8101, su fecha de obtencion y las reglas por entorno y codigo en PostgreSQL. No hay fecha de vigencia oficial en la respuesta. Si una consulta no figura en una respuesta 8101 valida, se aplica la politica local descrita mas abajo. Los servicios auxiliares sin codigo no reciben un limite inventado.

Antes de cada POST de ejecucion, el backend reserva atomica y conjuntamente los plazos por agente y certificado en PostgreSQL. Si hay espera, la tarea permanece en curso y el cliente registra la hora de continuacion; `GET /omie/minimums/:codigo` y la pantalla de descargas la muestran sin llamar a OMIE. Una respuesta HTTP, incluso Fault o rechazo por frecuencia, adelanta el contador local a la hora de recepcion completa de la respuesta, que es posterior a la recepcion por OMIE. Se suman los milisegundos de 8101 y un margen operativo de 1000 ms. Si el transporte falla y no se sabe si OMIE recibio la peticion, la reserva se conserva hasta timeout + minimo + margen. Mientras falta respuesta, un latido prolonga la reserva sin mantener una transaccion abierta.

Con `OMIE_SIOM2_8101_ON_DEMAND_ENABLED=true` y `OMIE_SIOM2_8101_MAX_AGE_SECONDS=86400` se comprueba la antiguedad antes de cada reserva de una consulta con codigo, tambien durante lotes largos y tras una espera. Las 24 horas son una politica local, no una vigencia oficial ni una frecuencia recomendada por OMIE. Durante ese plazo se reutiliza el snapshot aunque haya actividad; la primera operacion posterior al plazo solicita el refresco. No hay temporizador de refresco ni llamadas 8101 cuando no hay actividad. `OMIE_SIOM2_8101_REFRESH_ENABLED` debe permanecer `false`; el antiguo refresco periodico ya no se admite.

Si las reglas han caducado, una sola instancia obtiene el lease PostgreSQL y ejecuta 8101 bajo su propio minimo; las demas esperan el mismo resultado sin abrir una transaccion durante la red. Cada respuesta de refresco se guarda primero, con sus bytes HTTP originales y diagnostico sanitizado, en `omie_siom2_refresh_attempts`. Solo una respuesta SOAP de ejecucion 8101 valida reemplaza atomica y conjuntamente el ultimo cuerpo valido, fecha y reglas. Los intentos rechazados permanecen separados. Los contadores y reservas existentes no se borran. Si falla, se conservan la respuesta anterior y el diagnostico, se bloquean los envios con reglas caducadas y se aplica una pausa local de 60 segundos antes de permitir otro intento por nueva actividad. Un HTTP 429 invalida las reglas y, si incluye `Retry-After` en segundos o fecha HTTP, prolonga una barrera compartida por entorno en `omie_siom2_retry_barriers`; ninguna consulta, incluida 8101, se envia antes del plazo. Esta barrera no acorta los minimos ni la pausa local. La consulta rechazada no se repite automaticamente. No se han identificado codigos SOAP oficiales de rechazo por frecuencia, por lo que no se infiere ese motivo de otros Faults. Una ejecucion sin catalogo local solo consulta la configuracion del codigo solicitado; generar todo el directorio requiere una accion explicita. Las llamadas de Enerlike no se coordinan mediante el estado PostgreSQL de esta aplicacion.

La respuesta 8101 observada en OMIE PROD el 30/11/2026 incluyo 115 reglas, pero ninguna para las consultas de control 8100 y 8101. Se conserva el catalogo recibido sin inventar filas. Si hay un snapshot 8101 valido y falta una de esas dos reglas, las reservas de esa consulta usan un minimo local de 60 segundos por agente y certificado, mas el margen operativo de 1000 ms. `GET /omie/minimums/:codigo` indica `minimumSource=LOCAL_CONTROL_FLOOR` en ese caso. Para cualquier otra consulta ausente de un catalogo 8101 valido, se permite el envio sin minimo publicado (`minimumSource=NO_OMIE_RULE`); se conserva el margen operativo de 1000 ms y siguen aplicandose las franjas 8100 y la barrera de reintento. Sin un primer catalogo 8101 valido, el envio permanece bloqueado.

### Intervalos de exclusion SIOM2 (consulta 8100)

Con `OMIE_SIOM2_8100_BLOCK_ENABLED=true`, `OMIE_SIOM2_8100_ON_DEMAND_ENABLED=true`, `OMIE_SIOM2_8100_MAX_AGE_SECONDS=86400` y `OMIE_SIOM2_8100_TIME_ZONE=Europe/Madrid` se aplican las franjas de exclusion. Durante esas 24 horas se reutiliza el snapshot aunque haya actividad; la primera operacion posterior al plazo solicita el refresco. El usuario ha confirmado que HoraIni y HoraFin están expresadas en hora de Madrid. El XML no declara la zona, de modo que la pantalla separa esa confirmación de la información original. El control evalúa la hora actual de cada envío, nunca la fecha de los datos solicitados.

La respuesta TEST inicial de 12/11/2026 contenía 64 franjas para 16 códigos, todas con `TipoAcceso=AMBAS` y horarios interpretables. El cuerpo SOAP original y la fecha de obtención permanecen en `omie_siom2_exclusion_snapshots`; las filas están en `omie_siom2_exclusion_rules`. Los intentos de refresco se guardan antes de validar en `omie_siom2_exclusion_attempts`. Una respuesta fallida no reemplaza el último snapshot válido. La ausencia de fila solo se refiere al snapshot vigente.

Para SIOM2/SOAP se aplican `AMBAS` y `Web Service`; `Web` corresponde a acceso web. La definición local acredita esos textos; si llega un valor distinto se conserva y bloquea con explicación únicamente el código afectado. Un horario mal formado también bloquea el código afectado. Si falta un código legible, se rechaza el snapshot completo. No se inventan nuevos literales de máquina.

La política local incluye HoraIni y HoraFin y añade un segundo después del final: una franja que acaba a las 10:15:00 aún bloquea a las 10:15:01 y permite continuar desde las 10:15:02. Se interpreta una franja que cruza medianoche como continua hasta el día siguiente. La zona IANA Europe/Madrid resuelve invierno y verano sin depender del contenedor. El XML y la diapositiva de OMIE no definen oficialmente los extremos, margen, cruce de medianoche ni vigencia; los 60 segundos son la antigüedad máxima elegida para DEV TEST, no una recomendación de sondeo.

El refresco es bajo demanda. Comparte un lease PostgreSQL entre instancias, respeta el mínimo 8101 de la propia 8100 y la barrera `Retry-After`, sin regenerar el catálogo ni abrir transacciones durante la red. Después de cualquier espera se comprueban de nuevo 8100 y 8101 antes del POST. Una reserva cancelada antes del envío no se contabiliza. El automatismo de descargas de DEV permanece desactivado.

Siguen pendientes de confirmación formal por OMIE el tratamiento de extremos y franjas nocturnas, posibles literales adicionales de TipoAcceso y una vigencia oficial.

El servicio Docker `api` arranca sin ejecutar migraciones Prisma; aplique las migraciones de forma explicita cuando correspondan.

La habilitación formal de OMIE y los permisos de cada código siguen sujetos a verificación oficial.

# SIPS CNMC

El módulo **SIPS | Puntos de suministro** consulta Datos PS y Consumos PS para un CUPS y guarda cada resultado de forma independiente en PostgreSQL. La configuración de credenciales se abre desde la propia pantalla para el usuario administrador.

Configure `CNMC_CONFIG_ENCRYPTION_KEY` como una clave aleatoria estable fuera de PostgreSQL antes de guardar credenciales. En Docker local se lee del `.env` ignorado por Git. `APP_AUTH_ADMIN_USERS` permite indicar los usuarios que administran la configuración; si se omite, la única cuenta de acceso de la aplicación es administradora. `SIPS_HOLDER_USERS` concede por separado acceso a los campos del titular. `CNMC_PREPROD_BASE_URL` es obligatorio al seleccionar preproducción. Las copias cifradas de las respuestas se retienen 365 días por defecto (`SIPS_SNAPSHOT_RETENTION_DAYS`); los metadatos de auditoría permanecen.

La migración se aplica con `prisma migrate deploy` al iniciar la API en Docker. Las pruebas focalizadas se ejecutan desde `apps/api` con `node --test -r ts-node/register/transpile-only src/sips/sips.spec.ts`. Si los dos CSV de ejemplo están en `Downloads`, la prueba verifica también sus 103 y 30 columnas reales.
