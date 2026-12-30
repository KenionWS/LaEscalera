# Piso 8

By Kenion.

Juego de fin de año: la tele muestra los desafíos y cada uno juega desde su celu.

## Probar en la compu (Windows)

1. Instalar [Node.js](https://nodejs.org) 18 o más nuevo.
2. Doble clic en `Jugar.bat`. Se abre la pantalla de la tele.
3. Para sumar jugadores, escanear el QR con celus del mismo wifi.

Hacen falta 2 jugadores como mínimo. Para probar sin celus, abrí
`http://localhost:3000` en una ventana normal y en otra de incógnito.

## Cargar preguntas, consignas y fotos

Con el juego abierto, entrá a `/admin` (en la compu, `http://localhost:3000/admin`).
Ahí se agrega, edita y borra todo, se prenden o apagan juegos y se define el orden.

- Se guarda en la carpeta `datos/`, que **no se sube a GitHub**.
- `contenido.js` es solo el contenido inicial. Deja de usarse cuando se guarda algo en el admin.
- En "Copia de seguridad" se descarga todo en un archivo, y se restaura en otro lado.

## Online

- Comando de inicio: `npm start`
- `CLAVE` (obligatoria, 8 caracteres o más): abre la tele y el admin. No la subas al repositorio.
- `DATOS` (necesaria en Hostinger): ruta de una carpeta fuera del código, por ejemplo `/home/usuario/escalera-datos`. Sin esto, cada deploy borra lo cargado en el admin.
- Tele: `https://tu-subdominio/tv`. Admin: `https://tu-subdominio/admin`.
- Para saber dónde guarda el servidor: `/admin`, en "Copia de seguridad". Si los datos corren riesgo de borrarse, el admin muestra un cartel amarillo.
