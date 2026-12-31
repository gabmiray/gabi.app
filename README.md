# Cuadrante

App para preparar el cuadrante semanal del personal de sala: de las funciones de la semana (hora, aforo, oros, CX) a los turnos, y de los turnos al reparto por persona. Incluye un asistente con IA.

## Desarrollo

```bash
npm install
npm run dev     # app en local (sin asistente)
npm test        # pruebas del motor, las reglas y la IA
npm run lint
npm run build
```

Para probar también el asistente en local: `npx vercel dev`, con las variables de abajo en `.env.local`.

## Variables en Vercel

| Variable | Obligatoria | Para qué |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | Sí, para la IA | Clave de la cuenta de Claude Console |
| `APP_PASSWORD` | Sí, para la IA | Contraseña que pide el asistente. Usa una larga |
| `ANTHROPIC_MODEL` | No | Cambia el modelo |

Tras añadirlas o cambiarlas hay que volver a desplegar. Sin ellas, la app funciona igual pero sin asistente.

## Cómo está organizado

- `src/lib/engine.js`: reparto de personas (generar, ajustar con cambios mínimos, comparar).
- `src/lib/rules.js`: reglas de horarios, de funciones a turnos.
- `src/lib/data.js`: modelo de datos, migración y cambio de semana.
- `src/lib/stats.js`: historial de puestos por persona.
- `src/lib/host.js`: diferencias cuando la app se abre como vista previa dentro de Claude.
- `src/lib/assistantTools.js`: lo único que la IA puede hacer, siempre sobre un borrador.
- `api/assistant.js`: función de servidor que habla con Claude. La clave no sale de ahí.
- `src/views`, `src/components`: pantallas.

Vista previa para publicar como página de Claude: `npx vite build --base ./ --outDir <carpeta>`.

Personal externo: en Equipo, quien se marca como externo sale en el cuadrante pero sus horas no cuentan. Si tiene puestos fijos, sale en ellos sin horario los días elegidos.

Los datos se guardan en el navegador de cada persona. No se sincronizan entre dispositivos: para pasarlos, usa Exportar e Importar copia. No subas esas copias al repositorio.
