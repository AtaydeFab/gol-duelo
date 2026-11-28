# Respuestas sugeridas para la Play Console

Basadas en lo que hace el código (revisa si cambias algo: anuncios, analítica, Sentry, etc.).

## Contenido de la app

| Sección | Respuesta |
|---|---|
| Política de privacidad | `https://ataydefab.github.io/gol-duelo/privacidad.html` |
| Acceso a la app | Toda la funcionalidad está disponible sin credenciales especiales (cuenta anónima automática). |
| Anuncios | **Sí, contiene anuncios** (AdMob). |
| Público objetivo y contenido | Grupos de edad: **13–15, 16–17 y 18+**. **No** atrae principalmente a niños. No está en el programa "Aprobado por profesores". |
| Apps de noticias | No. |
| Apps de salud / COVID / VPN / Finanzas / Gobierno | No. |
| ID de publicidad | **Sí** se usa (AdMob), para publicidad y analítica de anuncios. El manifiesto declara `com.google.android.gms.permission.AD_ID`. |
| Cajas de botín (loot boxes) | Sí: los cofres tienen contenido aleatorio y **las probabilidades se muestran en el juego** (pantalla del cofre → "Probabilidades"). Se pueden acelerar con gemas, que se compran con dinero real. |

## Seguridad de los datos (Data safety)

**¿Recopila o comparte datos de usuario?** Sí.
**¿Los datos se cifran en tránsito?** Sí (HTTPS/WSS).
**¿Ofreces una forma de pedir que se borren los datos?** Sí: en la app (Perfil → Borrar cuenta) y en `https://ataydefab.github.io/gol-duelo/borrar-cuenta.html`.

| Tipo de dato (categoría de Google) | Recopilado | Compartido | Opcional | Finalidad |
|---|---|---|---|---|
| Información personal → **Nombre** (nombre de jugador) | Sí | No | No (se genera solo; editable) | Funcionalidad de la app, gestión de la cuenta |
| Información personal → **Correo electrónico** | Sí | No | **Sí** (solo con "Guardar con Google") | Gestión de la cuenta |
| Información personal → **ID de usuario** | Sí | No | No | Funcionalidad, gestión de la cuenta, prevención de fraude |
| Ubicación aproximada | **No** (el país lo elige el jugador; se declara como "Otra información" si quieres ser conservador) | — | — | — |
| Información financiera → **Historial de compras** | Sí | No | Sí (solo si compra) | Funcionalidad, prevención de fraude |
| Actividad en apps → **Interacciones en la app** (partidos, progreso) | Sí | No | No | Funcionalidad, analítica |
| Actividad en apps → **Otro contenido generado por el usuario** | No | — | — | — |
| ID del dispositivo u otros → **ID de dispositivo o de publicidad** | Sí | **Sí** (Google AdMob) | No* | Publicidad o marketing, analítica, prevención de fraude |
| Información y rendimiento de la app → **Diagnóstico** | Sí (lo recoge el SDK de AdMob) | Sí (Google) | No | Analítica, prevención de fraude |

\* En el EEE/Reino Unido el usuario puede negar el consentimiento de anuncios personalizados (Google UMP).

"Compartir" no incluye a proveedores de servicios que tratan datos en tu nombre (Supabase, servidor propio), según la definición de Google.

## Clasificación de contenido (IARC)

Categoría: **Juego**. Respuestas del cuestionario:

| Pregunta | Respuesta |
|---|---|
| Violencia | **No** (fútbol caricaturesco; empujones y "congelar" sin sangre ni daño) |
| Miedo / horror | No |
| Sexualidad / desnudez | No |
| Lenguaje soez | No |
| Sustancias controladas (drogas, alcohol, tabaco) | No |
| Juegos de apuestas simulados | **No** (no hay apuestas ni casino) |
| Contenido generado por usuarios / interacción entre usuarios | Los jugadores **sí** interactúan (partidos en línea, ranking con nombres). **No** hay chat ni intercambio de texto libre; los nombres se filtran a letras, números y espacios. |
| Compras digitales | **Sí** (gemas, cosméticos, pase premium, quitar anuncios) |
| Comparte ubicación | No |
| Cajas de botín con dinero real | Sí, de forma indirecta (las gemas aceleran cofres) |

Resultado esperado: **PEGI 3 / ESRB Everyone** con avisos "Compras en la app" e "Interacción entre usuarios".

## Declaración de anuncios

- Contiene anuncios: **Sí**.
- Formatos: **intersticiales** (máx. 1 cada 3 partidos, nunca durante un partido) y **con recompensa** (opcionales: monedas, abrir cofre ya, cofre ×2, nuevas misiones).
- No hay anuncios engañosos, ni que imiten la interfaz, ni que aparezcan al abrir la app.
- Mediación: no (solo AdMob).
- Compra "Quitar anuncios": elimina los intersticiales; los de recompensa siguen siendo opcionales.

## Precios y distribución

- Gratis, con compras integradas.
- Países: todos (o los que elijas).
- Contiene compras dentro de la app: sí.
- Categoría: **Juegos → Deportes**. Etiquetas sugeridas: Fútbol, Arcade, Multijugador, Casual.
