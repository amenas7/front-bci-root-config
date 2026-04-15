# single-spa-bci

Aplicación web basada en **microfrontends** con [single-spa](https://single-spa.js.org/). Compuesta por dos proyectos independientes:

| Proyecto           | Rol                            | Puerto |
| ------------------ | ------------------------------ | ------ |
| `root-config`      | Contenedor orquestador (shell) | `9000` |
| `dashboard-widget` | Microfrontend Angular (MFE)    | `4201` |

---

## Requisitos previos

- Node.js >= 18
- npm >= 9
- Ambos proyectos deben levantarse simultáneamente para funcionar en desarrollo

---

## Instalación

Ejecutar en cada proyecto de forma independiente:

```bash
# Contenedor
cd root-config
npm install

# MFE
cd dashboard-widget
npm install
```

---

## Levantar el proyecto

Cada proyecto requiere su propio proceso. Abrirlos en terminales separadas:

```bash
# Terminal 1 — contenedor (shell)
cd root-config
npm start
# Disponible en http://localhost:9000

# Terminal 2 — MFE dashboard
cd dashboard-widget
npm start
# Disponible en http://localhost:4201
```

Una vez ambos están corriendo, acceder a `http://localhost:9000`. El contenedor carga el MFE automáticamente.

### Rutas disponibles

| URL                                        | Resultado                               |
| ------------------------------------------ | --------------------------------------- |
| `http://localhost:9000/`                   | Redirige automáticamente a `/dashboard` |
| `http://localhost:9000/dashboard`          | Renderiza el MFE `dashboard-widget`     |
| `http://localhost:9000/<ruta-inexistente>` | Muestra la página 404 del MFE           |

### BFF requerido

El MFE consume un BFF en `http://localhost:3000`. El endpoint esperado es:

```
GET http://localhost:3000/api/dashboard-widget?location={ciudad}
```

---

## Tests unitarios

El proyecto `dashboard-widget` usa **Jest** con `jest-preset-angular` como runner. El `root-config` usa Jest con Babel.

```bash
cd dashboard-widget

# Ejecutar todos los tests
npm test

# Modo watch (re-ejecuta al guardar)
npm run test:watch

# Reporte de cobertura (genera /coverage)
npm run test:coverage
```

Los specs están ubicados junto a sus implementaciones (`*.spec.ts`) bajo `src/app/**`.

### Cobertura configurada

```
src/app/**/*.ts
Excluidos: *.module.ts | *.routes.ts | main.ts | app.config.ts
Reportes:  text | lcov | html  →  /dashboard-widget/coverage/
```

---

## Arquitectura

### Microfrontends con single-spa

El `root-config` actúa como orquestador: registra los MFEs, gestiona el ciclo de vida (mount/unmount) según la ruta activa y define el layout mediante `single-spa-layout`. El MFE `dashboard-widget` es completamente independiente en su proceso de build, dependencias y despliegue.

```
root-config (puerto 9000)
└── @bci/dashboard-widget  →  //localhost:4201/main.js
```

### Arquitectura Hexagonal aplicada al MFE

El MFE `dashboard-widget` sigue una arquitectura hexagonal (ports & adapters) organizada por features. Cada feature es un bounded context independiente:

```
src/app/
├── core/                        # Infraestructura transversal
│   ├── interceptors/            # Adaptadores HTTP de salida (error handling)
│   └── tokens/                  # Puertos de configuración (InjectionToken)
│
├── features/
│   └── dashboard/               # Bounded context: Dashboard
│       ├── domain/              # Núcleo del dominio (hexágono interior)
│       │   ├── models/          # Modelos de dominio (contratos tipados)
│       │   └── services/        # Servicios de dominio (lógica de negocio)
│       └── pages/               # Adaptadores de entrada (UI / presentación)
│           └── dashboard-page/
│               └── components/  # Componentes de presentación internos
│
├── shared/                      # Capacidades compartidas (notificaciones, utils)
└── app.routes.ts                # Enrutamiento del shell interno
```

**Capas y responsabilidades:**

| Capa            | Carpeta                              | Descripción                                                  |
| --------------- | ------------------------------------ | ------------------------------------------------------------ |
| Dominio         | `features/*/domain/`                 | Modelos y servicios de negocio sin dependencias de framework |
| Aplicación      | `features/*/pages/`                  | Orquesta casos de uso, conecta dominio con presentación      |
| Infraestructura | `core/interceptors/`, `core/tokens/` | Adaptadores HTTP, tokens de inyección                        |
| Presentación    | `pages/`, `shared/components/`       | Componentes Angular standalone                               |

### DDD — Domain-Driven Design

Cada feature bajo `features/` representa un **bounded context** con su propio modelo de dominio:

- **Modelos de dominio** en `domain/models/`: contratos tipados (`DashboardWidgetBffResponse`) que representan el lenguaje ubicuo del dominio.
- **Servicios de dominio** en `domain/services/`: `DashboardBffApiService` como adaptador de salida hacia el BFF; `ThemeService` como servicio de estado del contexto de presentación.
- **Aislamiento de contextos**: cada feature define sus propios tipos y servicios sin acoplamiento directo a otros features.

---

## Patrones de diseño

### Adapter (Adaptador)

`DashboardBffApiService` actúa como adaptador entre la capa de dominio y la API HTTP del BFF. Traduce la llamada del dominio (`getAggregated(location)`) al protocolo HTTP concreto, aislando el resto de la aplicación de los detalles de transporte.

```
DashboardPageComponent  →  DashboardBffApiService (Adapter)  →  BFF HTTP API
```

### Token de inyección (Puerto de configuración)

`BFF_API_BASE_URL` y `MFE_BASE_URL` son `InjectionToken` que actúan como puertos de configuración. Desacoplan la implementación del valor concreto, facilitando la sustitución en tests o entornos distintos sin modificar el código de producción.

```typescript
// Puerto
export const BFF_API_BASE_URL = new InjectionToken<string>('BFF_API_BASE_URL');

// Binding en app.config.ts (configurable por entorno)
{ provide: BFF_API_BASE_URL, useValue: 'http://localhost:3000' }
```

### Interceptor funcional (Chain of Responsibility)

`errorInterceptor` implementa el patrón de cadena de responsabilidad de Angular HTTP. Intercepta todas las respuestas de error, mapea códigos HTTP a mensajes UX, registra en consola y notifica al usuario cuando corresponde. Su diseño funcional (`HttpInterceptorFn`) lo hace testeable de forma aislada.

### Signal + Observer (Estado reactivo)

El estado de la página (`loading`, `error`, `data`, `bitcoinHistoricalData`) se gestiona con **Signals** de Angular 18 para reactividad granular. Las llamadas HTTP usan **RxJS** (`Observable`, `finalize`, `catchError`) para manejar efectos secundarios asíncronos.

```typescript
protected readonly loading = signal(false);
protected readonly data   = signal<DashboardWidgetBffResponse | null>(null);
```

### Tema dinámico (Strategy)

`ThemeService` implementa el patrón Strategy para la gestión del tema (`light` / `dark`): detecta la preferencia del sistema operativo vía `matchMedia`, persiste en `localStorage` y expone el tema actual como Signal de solo lectura. Los componentes aplican el tema vía `host binding` en el atributo `data-theme`, manteniendo los estilos desacoplados de la lógica.

---

## Política de reintentos hacia el backend

**El MFE no implementa reintentos en el cliente.** Esta decisión es deliberada:

- Los reintentos frente a proveedores externos (WeatherAPI, CoinDesk) son responsabilidad del **BFF**, que tiene contexto sobre los SLAs de cada API, aplica backoff exponencial y evita amplificar la carga en el cliente.
- El interceptor `errorInterceptor` en el MFE se limita a capturar el error final que el BFF propaga, mostrarlo como notificación UX y re-lanzarlo para que el componente actualice su estado de error.

```
MFE  →  BFF (aplica reintentos con backoff)  →  WeatherAPI / CoinDesk
           └── error final  →  errorInterceptor  →  NotificationService
```

---

## Variables de entorno (desarrollo)

Definidas en `dashboard-widget/src/app/app.config.ts`:

| Token              | Valor por defecto       | Descripción                                     |
| ------------------ | ----------------------- | ----------------------------------------------- |
| `APP_BASE_HREF`    | `/dashboard`            | Base href del router Angular dentro del MFE     |
| `BFF_API_BASE_URL` | `http://localhost:3000` | URL base del BFF                                |
| `MFE_BASE_URL`     | `http://localhost:4201` | URL base para resolver assets estáticos del MFE |

---

## Registro de Prompts de IA

Documentación de los prompts más significativos utilizados durante el desarrollo del proyecto. En cada caso se indica qué se solicitó, qué devolvió la IA y cómo se adaptó la respuesta al contexto real del proyecto.

---

### Prompt 1 — Configuración inicial de single-spa con un MFE Angular standalone

**Prompt usado:**

> "Tengo un contenedor single-spa (root-config) en webpack y quiero integrar un MFE Angular 18 con componentes standalone. El MFE debe servir en el puerto 4201 y el contenedor en el 9000. ¿Cómo configuro el microfrontend-layout.html, el import map y el bootstrap con single-spa-angular para que el MFE se monte en la ruta /dashboard?"

**Cómo ayudó:**
La IA generó la estructura base del `microfrontend-layout.html` con `<single-spa-router>` y `<route path="dashboard">`, el bloque del import map en `index.ejs` apuntando a `//localhost:4201/main.js`, y el archivo `main.single-spa.ts` con `singleSpaAngular`, `bootstrapApplication`, `getSingleSpaExtraProviders`, `Router` y `NgZone`. Se adaptó agregando la configuración real de `APP_BASE_HREF: '/dashboard'` en `app.config.ts` y separando los providers de `appConfig` para que fueran reutilizables tanto en el arranque standalone como en el contexto single-spa.

---

### Prompt 2 — Arquitectura hexagonal con DDD en un MFE Angular por features

**Prompt usado:**

> "Quiero estructurar un MFE Angular 18 siguiendo arquitectura hexagonal y DDD. El dominio principal es un dashboard que consume un BFF. ¿Cómo organizo las carpetas para separar dominio, aplicación e infraestructura dentro de una estructura por features, usando componentes standalone y path aliases?"

**Cómo ayudó:**
La IA propuso la separación `features/<nombre>/domain/` para modelos y servicios de dominio, `features/<nombre>/pages/` como capa de aplicación/presentación, y `core/` para infraestructura transversal. Sugirió los path aliases `@features/*`, `@core/*`, `@shared/*`. Se adaptó añadiendo `core/tokens/` con `InjectionToken` como puertos de configuración explícitos (hexagonal ports), y ajustando `DashboardBffApiService` para que el comentario del patrón Adapter quedara documentado directamente en el servicio, reflejando la decisión arquitectónica real.

---

### Prompt 3 — Interceptor HTTP funcional con mapeo de errores y notificaciones

**Prompt usado:**

> "Necesito un interceptor HTTP funcional en Angular 18 (HttpInterceptorFn) que capture todos los errores de red y HTTP, los mapee a mensajes en español orientados al usuario según el código de estado (400, 401, 403, 404, 408, 429, 5xx), los registre en consola con contexto de URL y método, y emita una notificación global usando un NotificationService. Los errores de red en desarrollo no deben generar notificaciones."

**Cómo ayudó:**
La IA generó el esqueleto del interceptor funcional con `catchError`, `throwError` y el switch de códigos HTTP. Se refinó añadiendo la función `shouldNotifyUser` que filtra errores de red en desarrollo, el log estructurado con `{ url, method, status, message, error }`, y el comentario explícito que documenta que los reintentos son responsabilidad del BFF, no del cliente. Esto alineó el interceptor con la decisión de arquitectura ya tomada para el proyecto.

---

### Prompt 4 — Página 404 en single-spa: problema de ruta desconocida fuera del MFE

**Prompt usado:**

> "En mi proyecto single-spa, el MFE Angular solo se monta cuando la ruta empieza con /dashboard. Si el usuario navega a /cualquier-otra-cosa, la página queda en blanco porque single-spa no monta ninguna aplicación. Quiero que se muestre una página 404 que vive dentro del MFE. ¿Cuál es la forma correcta de manejar esto sin crear un MFE separado solo para la 404?"

**Cómo ayudó:**
La IA explicó las opciones disponibles: `<route default>` en el layout, un redirect genérico, o un listener en el root-config. Se eligió la solución propuesta de agregar un listener al evento `single-spa:routing-event` en `bci-root-config.ts` que detecta cuando la ruta no empieza con `/dashboard` y redirige a `/dashboard<ruta>`, preservando el path original para que el router interno de Angular lo resuelva con el wildcard `**`. Se descartó `<route default>` porque con `APP_BASE_HREF: '/dashboard'`, montar el MFE en rutas arbitrarias podría causar conflictos en el router Angular.

---

### Prompt 5 — Tests unitarios con Jest para componentes Angular 18 standalone con default export

**Prompt usado:**

> "Quiero escribir tests unitarios con Jest y jest-preset-angular para un componente Angular 18 standalone que usa default export, signals, servicios inyectados y una llamada HTTP que devuelve Observable. El componente tiene métodos protected. ¿Cómo configuro TestBed, mockeo los servicios sin módulos, accedo a los miembros protected desde el test, y verifico que window.location.href se asigna correctamente en un entorno jsdom?"

**Cómo ayudó:**
La IA generó la configuración de `TestBed.configureTestingModule` con `imports: [ComponenteStandalone]` y providers con objetos mock, el uso de `overrideComponent` para sustituir el template y evitar dependencias transitivas pesadas (chart.js, canvas), y el helper `page(c)` para acceder a miembros `protected` casteando a `Record<string, unknown>`. Para `window.location.href` sugirió `Object.defineProperty(window, 'location', { writable: true, value: { href: '' } })`. Se adaptó corrigiendo el import del componente de named import `{ DashboardPageComponent }` a default import `DashboardPageComponent`, que es el formato correcto para `export default class`.
