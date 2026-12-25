# Guía de contribución

Este documento explica cómo trabajar en `frontendGT7`: preparar el entorno, crear ramas, escribir commits, abrir Pull Requests, revisar y fusionar.

## Antes de empezar

Requisitos:

- Node.js 20 o superior (recomendado 24).
- npm.
- Git.

Puesta en marcha:

```bash
git clone https://github.com/neri-um/frontendGT7.git
cd frontendGT7
npm install
git config core.hooksPath .githooks
chmod +x .githooks/pre-commit .githooks/commit-msg
```

Comprueba el entorno:

```bash
npm run format:check
npm run lint
npm test
npm run build
```

## Hooks

El repositorio versiona dos hooks en `.githooks/`:

- `pre-commit`: ejecuta Prettier y re-añade los archivos formateados.
- `commit-msg`: valida que el mensaje siga Conventional Commits.

Cada clon debe activarlos una vez:

```bash
git config core.hooksPath .githooks
chmod +x .githooks/pre-commit .githooks/commit-msg
```

En Windows, ejecuta `chmod` desde Git Bash. Si un hook no se ejecuta, comprueba que `core.hooksPath` apunta a `.githooks`.

El hook `pre-commit` formatea todo el repositorio y re-añade los archivos modificados. Si tienes cambios a medias que no quieres incluir en el commit, haz `git stash` antes de commitear.

Los hooks locales se pueden saltar con `--no-verify`, pero el CI seguirá comprobando el formato. No uses `--no-verify` para evitar arreglar un problema.

## Flujo de trabajo

Seguimos GitHub Flow:

1. Crea o elige un issue.
2. Crea una rama corta desde `main`.
3. Implementa un cambio pequeño y coherente.
4. Añade o actualiza tests cuando exista código.
5. Haz commits siguiendo Conventional Commits.
6. Sube la rama y abre un Pull Request.
7. Resuelve la revisión y pon los checks en verde.
8. Fusiona y borra la rama.

`main` debe estar siempre en verde y desplegable.

## Ramas

| Prefijo     | Uso                                         | Ejemplo                 |
| ----------- | ------------------------------------------- | ----------------------- |
| `feat/`     | Nueva funcionalidad                         | `feat/login-form`       |
| `fix/`      | Corrección de un error                      | `fix/header-overflow`   |
| `docs/`     | Documentación                               | `docs/readme-setup`     |
| `test/`     | Tests                                       | `test/login-validation` |
| `refactor/` | Reestructuración sin cambiar comportamiento | `refactor/api-client`   |
| `chore/`    | Mantenimiento, dependencias, configuración  | `chore/update-prettier` |
| `ci/`       | Workflows y pipelines                       | `ci/add-cache`          |

Usa nombres cortos y en kebab-case. Borra la rama después del merge.

## Commits

Formato:

```text
tipo(ámbito): descripción en imperativo
```

El ámbito es opcional. La descripción empieza en minúscula y no lleva punto final.

Tipos permitidos:

| Tipo       | Cuándo se usa                                         |
| ---------- | ----------------------------------------------------- |
| `feat`     | Añade una funcionalidad nueva.                        |
| `fix`      | Corrige un error.                                     |
| `docs`     | Cambios solo en documentación.                        |
| `test`     | Añade o corrige tests sin tocar código de producción. |
| `refactor` | Reestructura código sin cambiar su comportamiento.    |
| `chore`    | Mantenimiento que no afecta al código ni a los tests. |
| `ci`       | Cambios en workflows o pipelines.                     |
| `build`    | Cambios en el sistema de build o dependencias.        |
| `perf`     | Mejora de rendimiento.                                |
| `style`    | Cambios de formato que no afectan al comportamiento.  |
| `revert`   | Revierte un commit anterior.                          |

Ejemplos:

```text
feat(ui): añade pantalla de login
fix(header): corrige desbordamiento en móvil
docs(readme): documenta la puesta en marcha
test(auth): cubre credenciales inválidas
chore(deps): actualiza prettier
ci: añade caché de npm
```

El hook `commit-msg` rechaza los mensajes que no cumplan el formato. Permite `Merge`, `Revert`, `fixup!` y `squash!`.

## Pull Requests

Antes de abrir un PR:

- El cambio debe estar enlazado a un issue con `Closes #N`.
- El PR debe ser pequeño y tener un único propósito.
- No mezcles refactors con funcionalidades.
- Los checks `lint`, `test`, `package` e `integration` deben estar en verde.
- El título del PR debe seguir Conventional Commits, porque se usará como mensaje si se hace squash.

La plantilla `.github/PULL_REQUEST_TEMPLATE.md` se carga automáticamente. Rellena:

- Qué hace el PR.
- Tipo de cambio.
- Cómo lo has probado.
- Checklist.
- Notas para quien revisa.

## Revisión

Para fusionar un PR:

- 1 aprobación como mínimo.
- Aprobación de un CODEOWNER.
- Todas las conversaciones resueltas.
- Checks `lint`, `test`, `package` e `integration` en verde.
- Rama actualizada respecto a `main`.
- Sin conflictos.

Quien revisa debe comentar lo que no vea claro y no limitarse a aprobar. Si se hacen cambios después de la aprobación, GitHub descarta la aprobación anterior.

## Estrategias de merge

Se permiten las tres estrategias y **elige quien fusiona**:

| Estrategia       | Historial resultante                                         | Cuándo tiene sentido                                         |
| ---------------- | ------------------------------------------------------------ | ------------------------------------------------------------ |
| Squash and merge | Un único commit por PR en `main`.                            | Opción por defecto: 1 PR = 1 cambio con significado.         |
| Merge commit     | Conserva los commits de la rama y añade un commit de fusión. | Ramas largas donde el detalle intermedio aporta.             |
| Rebase and merge | Reaplica los commits en `main` sin commit de fusión.         | Commits ya limpios y se quiere un historial lineal estricto. |

Si no hay una razón concreta para otra estrategia, usa **squash**. Si usas squash, revisa el título del PR antes de fusionar.

No hagas merge local de `main` y push directo: todo pasa por PR. En una rama de feature puedes usar `git push --force-with-lease` si has reescrito el historial, pero nunca en `main`.

## Protección de `main`

La configuración está en `.github/ruleset-main.json`. Para activarla:

1. Haz el primer push a `main` (todavía sin protección).
2. Espera a que el CI ejecute `lint`, `test`, `package` e `integration` al menos una vez.
3. Ve a **Settings → Rules → Rulesets → New ruleset → Import a ruleset**.
4. Selecciona `.github/ruleset-main.json` y guarda.

La regla incluye:

- Pull Request obligatorio antes de fusionar.
- 1 aprobación.
- Revisión de CODEOWNERS.
- Descarte de aprobaciones antiguas al hacer push.
- Conversaciones resueltas.
- Checks `lint`, `test`, `package` e `integration`, con rama actualizada.
- Bloqueo de force push.
- Bloqueo de borrado de `main`.
- Sin actores de bypass.

También se puede configurar a mano en **Settings → Rules** con los mismos valores.

Para comprobar que funciona:

```bash
git switch main
echo "prueba" >> README.md
git commit -am "chore: prueba de proteccion"
git push
# Debe fallar: los cambios deben entrar mediante un Pull Request

git reset --hard origin/main
```

## Issues y etiquetas

Hay dos plantillas:

- `.github/ISSUE_TEMPLATE/bug.md`
- `.github/ISSUE_TEMPLATE/enhancement.md`

Las etiquetas se definen en `.github/labels.yml` y se sincronizan con el workflow `labels.yml` al hacer push a `main`. También se pueden ejecutar manualmente desde **Actions → Sync labels → Run workflow**.

Etiquetas principales: `bug`, `enhancement`, `documentation`, `ci`, `dependencies`, `frontend`, `good first issue`, `help wanted`, `question`, `duplicate`, `invalid`, `wontfix`.

## CODEOWNERS

`.github/CODEOWNERS` asigna todo el repositorio a:

```text
@neri-um @swagdogeman @josejavierml03 @juanlaxO3
```

GitHub pedirá revisión a uno de ellos en cada PR. Para que funcione, las cuatro cuentas deben tener acceso de escritura al repositorio. Cuando existan carpetas de código, se puede afinar la propiedad por área editando ese archivo.

## Integración continua

El workflow `.github/workflows/ci.yml` se ejecuta en push a `main`, en Pull Requests y manualmente. Tiene cuatro jobs:

1. `lint`: `npm ci`, `npm run format:check` y `npm run lint`.
2. `test`: `npm ci` y `npm test`.
3. `package`: `npm ci`, `npm run build` y subida de `dist/` como artefacto.
4. `integration`: `npm ci`, `docker compose up -d --build --wait` y `npm run test:integration` contra el frontend y los seis microservicios reales. Depende de `test`.

Los comandos locales equivalentes son:

```bash
npm run format:check
npm run lint
npm test
npm run build
npm run test:integration
```

`npm test` ejecuta dos suites:

- `npm run test:contract`: tests de contrato de los mocks con `node:test` (`test/benchmarkMock.contract.test.js`).
- `npm run test:unit`: tests unitarios y de UI con Vitest y jsdom (`test/unit/**/*.test.js`).

Al añadir tests unitarios o de UI, colócalos en `test/unit/` con sufijo `.test.js`. Los tests de contrato se mantienen en su archivo para el runner de Node.

`npm run test:integration` ejecuta el build y los tests de integración de `test/integration/` con `node:test`. Sin variables adicionales arranca el frontend en modo mocks; con `INTEGRATION_FRONTEND_URL` y las variables `INTEGRATION_SERVICE_<LANG>_URL` prueba también los microservicios reales. El job `integration` del CI levanta el conjunto con Docker Compose y los ejecuta contra los seis servicios.

`npm run build` ejecuta `scripts/build.mjs` y genera el artefacto estático en `dist/` copiando `index.html`, `style.css`, `config.js` y `src/`. El job `package` falla si no se genera `dist/`.

## Secretos

No se suben tokens, contraseñas ni claves. Los secretos se configuran en **Settings → Secrets and variables → Actions** y se usan con `${{ secrets.NOMBRE }}`. Si sospechas que un secreto se ha filtrado, revócalo y cámbialo.

## Referencias

- [Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/)
- [GitHub Flow](https://docs.github.com/es/get-started/using-github/github-flow)
- [CODEOWNERS](https://docs.github.com/es/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners)
- [Rulesets](https://docs.github.com/es/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)
- [Plantillas de Pull Request](https://docs.github.com/es/communities/using-templates-to-encourage-useful-issues-and-pull-requests/creating-a-pull-request-template-for-your-repository)
