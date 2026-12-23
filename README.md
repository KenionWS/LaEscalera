# La Escalera

Juego de fin de año: la tele muestra los desafíos y cada uno juega desde su celu.

## Probar en la compu (Windows)

1. Instalar [Node.js](https://nodejs.org) 18 o más nuevo.
2. Doble clic en `Jugar.bat`. Se abre la pantalla de la tele.
3. Para sumar jugadores, escanear el QR con celus del mismo wifi.

Hacen falta 2 jugadores como mínimo. Para probar sin celus, abrí
`http://localhost:3000` en una ventana normal y en otra de incógnito.

## Cargar preguntas y consignas

Todo está en `contenido.js`. Después de guardar, cerrá y volvé a abrir el juego.

| Sección | Qué se carga |
| --- | --- |
| `orden` | El orden de los juegos. Vacío es al azar. |
| `preguntasFamilia` | Pregunta y 4 opciones. La correcta va primera. |
| `numerosFamilia` | Pregunta y un número. |
| `preguntas`, `numeros` | Lo mismo, pero de cultura general. |
| `telepatia`, `oveja` | Solo la consigna: cada uno escribe su respuesta. |
| `probable` | Cómo sigue "¿Quién es más probable que...?" |
| `dibujos`, `mesa` | Emojis de "Foto que se aclara" y "Memoria". |

Las fotos van en `fotos/`, en .jpg o .png. El nombre del archivo es la respuesta.
Se usan cuando hay 4 o más.

El mentiroso no se carga: cada uno escribe sus frases al entrar.
A ojo y Reloj mental se generan solos.

## Online

- Comando de inicio: `npm start`
- Variable de entorno obligatoria: `CLAVE` (8 caracteres o más). No la subas al repositorio.
- Tele: `https://tu-subdominio/tv`

Si el repositorio es público, también lo son las preguntas y las fotos de la familia.
