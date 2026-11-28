# Garage Barbería 2 · Sistema de gestión (REPO PRIVADO)

- `apps-script/` → backend (Google Apps Script) ligado a la hoja de cálculo y a la carpeta de fotos de Drive. Se sube con `clasp push --force --user synaptic`.
- `frontend/` → página web (HTML/JS estático) que consume la API. Configura la URL en `frontend/config.js`.
- `serve.js` → servidor local de prueba: `node serve.js` y abrir http://localhost:5173

## Seguridad
- Inicio de sesión con usuario/contraseña (hash SHA-256 con sal, 1000 iteraciones), bloqueo tras 5 intentos fallidos, sesiones de 12 h.
- Roles: `admin`, `operador`, `consulta` (solo lectura + aprobar gastos grandes).
- Fotos privadas en Drive: solo se sirven a usuarios con sesión y solo si están en la carpeta de la barbería.
- Auditoría de cada acción en la hoja `Auditoria`.
- NO subir `CREDENCIALES.txt`, `seed.json` ni `.clasp.json` (están en `.gitignore`).

## Redeploy del backend
```
cd apps-script
clasp push --force --user synaptic
clasp update-deployment <deploymentId> --user synaptic   # mantiene la URL /exec
```

## Barberos
- El admin crea el acceso en **Usuarios** (rol `barbero`, ligado a su ficha). En el primer ingreso cambia la clave y completa su perfil (nombre, cédula, teléfono) aceptando el tratamiento de datos.
- **Mi turno**: la entrada exige foto y ubicación; la salida exige ubicación. La ubicación solo se toma al pulsar el botón (no hay seguimiento continuo) y se compara con el radio del local (Asistencia → "Fijar con mi ubicación actual").
- Un barbero solo ve sus propios turnos, citas y servicios, y los clientes; no ve finanzas ni a otros barberos.
