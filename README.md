# GutaCrew Valorant Alerts — Live Match & Twitch-Style RR Alerts

![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=node.js&logoColor=white)
![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-10b981?style=flat-square)
![OBS Studio](https://img.shields.io/badge/OBS%20Studio-Browser%20Source%20%2B%20Lua-302E31?style=flat-square&logo=obsstudio&logoColor=white)
![License](https://img.shields.io/badge/License-All%20Rights%20Reserved-e11d48?style=flat-square)

> **Repositorio público de portafolio ("View-Only").** Todos los derechos reservados — consulta [LICENSE](LICENSE).

Sistema personalizado de overlays y alertas estilo Twitch para **OBS Studio** creado en exclusiva para el canal **[gutaardo16_](https://www.twitch.tv/gutaardo16_)** (*GutaCrew*).

---

## La Idea y Visión del Proyecto

Muchos directos de Valorant ya muestran un tracker estático con el rango o el balance de sesión, pero al terminar una clasificatoria faltaba el **momento visual tipo alerta de Twitch** que dispara la reacción del chat:

- Mostrar en directo el estado de la partida actual con una **barra mínima que desaparece automáticamente en los menús**.
- Al finalizar cada clasificatoria, lanzar una **alerta animada en pantalla** con los **RR perdidos o ganados**, estadísticas clave de la partida (**Mapa, Resultado, K/D/A, ACS y % de Headshot**) y una **barra animada de progreso hacia la meta de rango** (*Road to Ascendente 1*).
- Mantener la **identidad visual de GutaCrew** (obsidiana, rojo carmesí, esmeralda y dorado, marca de agua del logo GT y avatar del canal), con efectos diferenciados:
  - **Derrota**: efecto visual de **corte diagonal de cuchillo estilo Ghostface**, impacto en tarjeta y audio dramático.
  - **Victoria**: **destello esmeralda y dorado**, ráfaga de confeti táctico y **fanfarria victoriosa** sintetizada.

---

## Contexto de Desarrollo con IA

Este proyecto fue diseñado, iterado y construido en colaboración directa con un agente de IA (**Antigravity / Gemini**) aplicando un proceso iterativo centrado en producto:

- **Enfoque de producto**: refinado desde un prototipo de tracker genérico hacia un sistema dedicado exclusivamente a partidas en vivo + alertas post-partida tipo Twitch para complementar overlays existentes.
- **Ingeniería sin dependencias externas**: backend construido íntegramente con módulos nativos de **Node.js** y **Server-Sent Events (SSE)** para máxima ligereza (~20 MB de RAM) y reconexión automática en OBS.
- **Identidad visual y audio procedural**: paleta, tipografía y animaciones adaptadas directamente a la marca *GutaCrew*, junto con síntesis de audio balanceada en tiempo real mediante **Web Audio API**.
- **Ciclo de vida integrado con OBS Studio**: automatización nativa para sincronizar el arranque y cierre silencioso del motor con la sesión de streaming.

---

## Arquitectura General

```mermaid
flowchart LR
  A[Valorant Client<br/>Estado local] --> S[Motor Node.js<br/>Eventos SSE]
  B[API de Partidas<br/>MMR y Estadísticas] --> S
  S --> C[Overlays OBS<br/>Barra en vivo + Alerta Twitch]
  D[Panel de Control<br/>Configuración y Simulador] --> S
  O[OBS Studio<br/>Integración Lua] --> S
```

### Componentes principales
- **Motor y estado** (`server.js`, `src/`): detección de estado en vivo, consulta de MMR/estadísticas post-partida, cálculo de progreso hacia la meta de rango y difusión de eventos en tiempo real.
- **Capa visual y alertas** (`public/`): barra mínima de partida en vivo, motor de cola de alertas estilo Twitch, efectos visuales (corte Ghostface, destello esmeralda y confeti), audio procedural y panel de control con simulador.
- **Integración OBS** (`scripts/`): arranque y cierre silencioso sincronizado con OBS Studio.

---

## Licencia

**Source-Available Portfolio License — All Rights Reserved.**  
Este repositorio es público únicamente con fines de portafolio, revisión técnica e inspección visual. No está permitido copiar, desplegar, redistribuir ni crear derivados sin permiso expreso por escrito de **@gutaardo16_**. Consulta [LICENSE](LICENSE) para más detalles.
