# Autopartes - Consulta SUNARP (Extensión para Microsoft Edge)

Extensión Manifest V3 para el módulo **Por Placa** del catálogo de Autopartes. Abre la consulta oficial de SUNARP únicamente en una **pestaña inactiva** de Edge, precarga la placa, lee la respuesta oficial JSON (`model.imagen` o marca/modelo) con respaldo de lectura del DOM y devuelve el resultado al catálogo cerrando automáticamente la pestaña inactiva al terminar, cancelar o expirar.

## Privacidad y alcances
- **Sin OCR externo:** cuando SUNARP devuelve la ficha como imagen (`model.imagen` o `<img>`), el reconocimiento se realiza 100 % en el navegador mediante OCR local (`tesseract.js`). La imagen nunca se sube a servicios externos de OCR.
- **Sin datos personales:** no se transmite ni almacena propietario, DNI, VIN, motor ni dirección; el servidor guarda únicamente `placa`, `marca` y `modelo` para el cruce interno con Kodo y stock SAP.
- **Sin proveedores externos de placas:** la consulta desde el catálogo usa `skipExternalProvider=true`.
- **Sin evasión de CAPTCHA:** la extensión no resuelve ni omite CAPTCHAs. Si SUNARP exige una verificación interactiva, el catálogo muestra un aviso claro para que la persona abra esa pestaña y complete la verificación manualmente.
- **Sin instalación silenciosa desde la web:** React solo detecta si la extensión está instalada en Edge y, cuando falta, informa al usuario cómo instalarla.

---

## Empaquetado reproducible y versionado

Antes de generar un paquete de distribución o actualización:
1. Actualiza el campo `"version"` en `sunarp-extension/manifest.json` siguiendo SemVer (`MAJOR.MINOR.PATCH`, por ejemplo `1.0.4` → `1.0.5`).
2. Ejecuta desde `grupoLeon_quoteModuleFront`:

```bash
npm run package:sunarp-extension
```

El script `scripts/package-sunarp-extension.mjs` valida `manifest.json`, verifica que no existan claves privadas ni secretos y genera:
- **Carpeta limpia lista para carga/verificación:** `dist-extension/sunarp-extension/`
- **ZIP reproducible listo para distribución / tienda:** `dist-extension/sunarp-extension-v<version>.zip`

Archivos incluidos en el paquete (sin secretos, claves `.pem` ni archivos de desarrollo):
- `manifest.json`
- `background.js`
- `catalog-bridge.js`
- `sunarp-network-bridge.js`
- `sunarp-page.js`

---

## 1. Instalación única para usuarios normales (Microsoft Edge Add-ons)

### Publicación / actualización (responsable técnico)
1. Genera el ZIP con `npm run package:sunarp-extension`.
2. Ingresa a **Microsoft Partner Center (Edge Add-ons)** y sube `dist-extension/sunarp-extension-v<version>.zip` (puede publicarse como pública o **no listada** por enlace directo para el equipo).
3. Para futuras actualizaciones, incrementa `"version"` en `manifest.json`, vuelve a generar el ZIP y súbelo a Partner Center. Edge actualizará la extensión automáticamente en todos los usuarios.

### Instalación por el usuario final (una sola vez)
1. Abre en Microsoft Edge el enlace de **Autopartes - Consulta SUNARP** en **Microsoft Edge Add-ons**.
2. Haz clic en **Obtener** → **Agregar extensión**.
3. Regresa a la pestaña del catálogo (`https://app.autopartes.pe/catalog` o `https://pruebas.autopartes.pe/catalog`) y presiona **F5**.
4. En **Por Placa** aparecerá el indicador **Extensión Edge activa**. No requiere volver a instalarse.

---

## 2. Instalación administrada en equipos corporativos (Política de Edge)

Si la empresa administra Microsoft Edge mediante **Active Directory (GPO)**, **Microsoft Intune** o el Registro de Windows, el equipo de TI puede instalar y mantener actualizada la extensión automáticamente sin pasos manuales por usuario.

> **Requiere permisos de administrador** del equipo o consola de administración (GPO / Intune).

### Opción A: Forzar instalación desde Microsoft Edge Add-ons (recomendada)
Configura la directiva **`ExtensionInstallForcelist`** (Controla qué extensiones se instalan en segundo plano):
- **Ruta en GPO / ADMX:** `Configuración del equipo` → `Plantillas administrativas` → `Microsoft Edge` → `Extensiones` → **Controlar qué extensiones se instalan en segundo plano**
- **Ruta en Registro Windows:** `HKLM\SOFTWARE\Policies\Microsoft\Edge\ExtensionInstallForcelist`
- **Valor de cadena (`REG_SZ`, nombre `1`, `2`, etc.):**
  ```text
  <EXTENSION_ID>;https://edge.microsoft.com/extensionwebstorebase/v1/crx
  ```
- Si existe bloqueo global de extensiones (`ExtensionInstallBlocklist = *`), agrega también `<EXTENSION_ID>` en `ExtensionInstallAllowlist`.

### Opción B: Distribución privada interna (CRX + servidor HTTPS interno)
Si no se publica en Edge Add-ons, TI debe:
1. Empaquetar `dist-extension/sunarp-extension/` como `.crx` firmado con una clave privada corporativa (**.pem resguardada solo por TI, nunca en el repositorio**).
2. Alojar el `.crx` y un manifiesto `update.xml` en un servidor HTTPS interno.
3. Registrar `<EXTENSION_ID>;https://tu-servidor-interno/edge/sunarp/update.xml` en `ExtensionInstallForcelist` (y habilitar `ExtensionInstallSources` si aplica).

Para verificar que la política quedó aplicada en el equipo del usuario, abre `edge://policy` y confirma `ExtensionInstallForcelist`.

---

## 3. Instalación y actualización local (Desarrollo / QA)

1. Ejecuta `npm run package:sunarp-extension` (o usa la carpeta `sunarp-extension/`).
2. En Edge, abre `edge://extensions` y activa **Modo de desarrollador**.
3. Pulsa **Cargar descomprimida** y selecciona `dist-extension/sunarp-extension` (o `sunarp-extension`).
4. Para actualizar tras cambios locales, regenera el paquete, pulsa **Actualizar / Recargar (↻)** en `edge://extensions` y presiona **F5** en el catálogo.

---

## Uso diario en el catálogo
1. Abre la pestaña **Por Placa**, escribe la placa y pulsa **Consultar**.
2. Si la placa ya existe en la caché de BD, carga al instante los repuestos, kits y stock SAP.
3. Si aún no está en caché, la extensión abre SUNARP en una **pestaña inactiva** (el catálogo permanece al frente), precarga la placa, obtiene marca y modelo (por JSON oficial o OCR local), guarda la asociación en el catálogo, carga equivalencias + stock SAP y cierra la pestaña inactiva automáticamente.
4. Si SUNARP solicita una verificación interactiva (CAPTCHA), el catálogo muestra el estado correspondiente para que cambies a esa pestaña y la resuelvas manualmente.
