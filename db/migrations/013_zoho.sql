-- Integración con Zoho CRM en la ficha de contacto
-- 1) Permiso para ver los datos de inversión que se leen de Zoho.
-- 2) El enlace con Zoho (personas.zoho_id) solo lo escribe el servidor.

-- Los importes no se guardan aquí: se leen de Zoho al abrir la ficha, y solo si
-- el empleado es administrador o tiene este permiso.
ALTER TABLE crm.permisos ADD COLUMN ve_inversion boolean NOT NULL DEFAULT false;

-- Hasta ahora un empleado podía actualizar cualquier columna de las personas que
-- conoce, incluida zoho_id: bastaba para apuntar un contacto suyo a otro inversor.
REVOKE INSERT, UPDATE ON crm.personas FROM authenticated;
GRANT UPDATE (nombre, email, telefono, cargo, empresa_id) ON crm.personas TO authenticated;
