-- ImparComm · Equipos
-- Un equipo (p. ej. «Investment team») agrupa a varios empleados. Cada miembro
-- decide, por equipo, si comparte con sus compañeros su calendario y/o sus
-- contactos (las dos cosas activadas al entrar).
--   · Calendario compartido: los compañeros ven sus reuniones en la Agenda, con
--     asistentes, notas y etiquetas de la reunión, y pueden añadirles notas y
--     etiquetas.
--   · Contactos compartidos: los compañeros ven sus contactos no archivados, con
--     etiquetas y notas, y pueden etiquetarlos y anotarlos. El estado (por
--     clasificar / clasificado / archivado) sigue siendo de cada uno.
-- Sin equipos, nadie ve nada distinto de lo que veía antes.

-- ─────────────────────────────────────────────────────────────────────────────
-- Tablas
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE crm.equipos (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre     text NOT NULL CHECK (length(btrim(nombre)) BETWEEN 1 AND 80),
  creado_por uuid REFERENCES auth.users (id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX equipos_nombre_uq ON crm.equipos (lower(btrim(nombre)));

CREATE TABLE crm.equipo_miembros (
  equipo_id           uuid NOT NULL REFERENCES crm.equipos (id) ON DELETE CASCADE,
  user_id             uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  comparte_calendario boolean NOT NULL DEFAULT true,
  comparte_contactos  boolean NOT NULL DEFAULT true,
  created_at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (equipo_id, user_id)
);
CREATE INDEX equipo_miembros_user_idx ON crm.equipo_miembros (user_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- Funciones de apoyo a RLS
-- ─────────────────────────────────────────────────────────────────────────────
CREATE FUNCTION crm.es_miembro(p_equipo uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = crm, public AS $$
  SELECT EXISTS (SELECT 1 FROM crm.equipo_miembros
                  WHERE equipo_id = p_equipo AND user_id = auth.uid());
$$;

-- ¿Este empleado comparte su calendario conmigo (en algún equipo común)?
CREATE FUNCTION crm.comparte_calendario(p_empleado uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = crm, public AS $$
  SELECT p_empleado <> auth.uid() AND EXISTS (
    SELECT 1 FROM crm.equipo_miembros otro
      JOIN crm.equipo_miembros yo ON yo.equipo_id = otro.equipo_id
     WHERE otro.user_id = p_empleado AND otro.comparte_calendario AND yo.user_id = auth.uid());
$$;

-- ¿Este empleado comparte sus contactos conmigo?
CREATE FUNCTION crm.comparte_contactos(p_empleado uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = crm, public AS $$
  SELECT p_empleado <> auth.uid() AND EXISTS (
    SELECT 1 FROM crm.equipo_miembros otro
      JOIN crm.equipo_miembros yo ON yo.equipo_id = otro.equipo_id
     WHERE otro.user_id = p_empleado AND otro.comparte_contactos AND yo.user_id = auth.uid());
$$;

-- ¿La reunión está en el calendario de un compañero que lo comparte conmigo?
CREATE FUNCTION crm.reunion_de_equipo(p_reunion uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = crm, public AS $$
  SELECT EXISTS (
    SELECT 1 FROM crm.reunion_empleados re
      JOIN crm.equipo_miembros otro ON otro.user_id = re.empleado_id AND otro.comparte_calendario
      JOIN crm.equipo_miembros yo ON yo.equipo_id = otro.equipo_id AND yo.user_id = auth.uid()
     WHERE re.reunion_id = p_reunion AND re.empleado_id <> auth.uid());
$$;

-- ¿La persona asiste a alguna reunión de un calendario compartido conmigo?
-- (Solo da para verla en la reunión: nombre, cargo y empresa.)
CREATE FUNCTION crm.persona_en_reunion_de_equipo(p_persona uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = crm, public AS $$
  SELECT EXISTS (
    SELECT 1 FROM crm.asistentes a
      JOIN crm.reunion_empleados re ON re.reunion_id = a.reunion_id
      JOIN crm.equipo_miembros otro ON otro.user_id = re.empleado_id AND otro.comparte_calendario
      JOIN crm.equipo_miembros yo ON yo.equipo_id = otro.equipo_id AND yo.user_id = auth.uid()
     WHERE a.persona_id = p_persona AND re.empleado_id <> auth.uid());
$$;

-- Conocer a una persona: tener relación con ella, o que la tenga (sin archivar)
-- un compañero que comparte sus contactos conmigo. De aquí cuelgan la ficha,
-- sus etiquetas, sus notas y sus reuniones.
CREATE OR REPLACE FUNCTION crm.conoce_persona(p_persona uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = crm, public AS $$
  SELECT EXISTS (SELECT 1 FROM crm.relaciones
                  WHERE persona_id = p_persona AND empleado_id = auth.uid())
      OR EXISTS (
        SELECT 1 FROM crm.relaciones r
          JOIN crm.equipo_miembros otro ON otro.user_id = r.empleado_id AND otro.comparte_contactos
          JOIN crm.equipo_miembros yo ON yo.equipo_id = otro.equipo_id AND yo.user_id = auth.uid()
         WHERE r.persona_id = p_persona AND r.estado <> 'archivada' AND r.empleado_id <> auth.uid());
$$;

CREATE OR REPLACE FUNCTION crm.reunion_visible(p_reunion uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = crm, public AS $$
  SELECT crm.is_admin()
      OR EXISTS (SELECT 1 FROM crm.reunion_empleados
                  WHERE reunion_id = p_reunion AND empleado_id = auth.uid())
      OR crm.reunion_de_equipo(p_reunion)
      OR EXISTS (SELECT 1 FROM crm.asistentes a
                  WHERE a.reunion_id = p_reunion AND crm.conoce_persona(a.persona_id));
$$;

-- Los miembros de un equipo se ven por su nombre aunque aún no tengan actividad.
CREATE OR REPLACE FUNCTION crm.es_empleado_crm(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = crm, public AS $$
  SELECT EXISTS (SELECT 1 FROM crm.relaciones WHERE empleado_id = p_user)
      OR EXISTS (SELECT 1 FROM crm.hitos WHERE abierto_por = p_user)
      OR EXISTS (SELECT 1 FROM crm.puntos WHERE empleado_id = p_user)
      OR EXISTS (SELECT 1 FROM crm.permisos WHERE user_id = p_user)
      OR EXISTS (SELECT 1 FROM crm.equipo_miembros WHERE user_id = p_user)
      OR EXISTS (SELECT 1 FROM crm.hito_persona WHERE incluida_por = p_user OR contactado_por = p_user)
      OR EXISTS (SELECT 1 FROM crm.hito_eventos WHERE empleado_id = p_user);
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- RLS de las tablas nuevas
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE crm.equipos ENABLE ROW LEVEL SECURITY;
CREATE POLICY equipos_select ON crm.equipos FOR SELECT TO authenticated
  USING (crm.is_admin() OR crm.es_miembro(id));
CREATE POLICY equipos_admin ON crm.equipos FOR ALL TO authenticated
  USING (crm.is_admin()) WITH CHECK (crm.is_admin());

ALTER TABLE crm.equipo_miembros ENABLE ROW LEVEL SECURITY;
CREATE POLICY equipo_miembros_select ON crm.equipo_miembros FOR SELECT TO authenticated
  USING (crm.is_admin() OR crm.es_miembro(equipo_id));
CREATE POLICY equipo_miembros_insert ON crm.equipo_miembros FOR INSERT TO authenticated
  WITH CHECK (crm.is_admin());
CREATE POLICY equipo_miembros_delete ON crm.equipo_miembros FOR DELETE TO authenticated
  USING (crm.is_admin());
-- Cada uno decide qué comparte (solo esas dos columnas, ver GRANT).
CREATE POLICY equipo_miembros_update ON crm.equipo_miembros FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

REVOKE ALL ON crm.equipos, crm.equipo_miembros FROM authenticated;
GRANT SELECT, DELETE ON crm.equipos, crm.equipo_miembros TO authenticated;
GRANT INSERT (nombre) ON crm.equipos TO authenticated;
GRANT UPDATE (nombre) ON crm.equipos TO authenticated;
GRANT INSERT (equipo_id, user_id) ON crm.equipo_miembros TO authenticated;
GRANT UPDATE (comparte_calendario, comparte_contactos) ON crm.equipo_miembros TO authenticated;
GRANT ALL ON crm.equipos, crm.equipo_miembros TO service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- Lo que abre compartir
-- ─────────────────────────────────────────────────────────────────────────────
-- Contactos del compañero (sin los archivados): para listarlos y saber de quién son.
DROP POLICY relaciones_select ON crm.relaciones;
CREATE POLICY relaciones_select ON crm.relaciones FOR SELECT TO authenticated
  USING (empleado_id = auth.uid() OR crm.is_admin()
         OR (crm.puede_bolsa() AND NOT crm.empleado_activo(empleado_id))
         OR (estado <> 'archivada' AND crm.comparte_contactos(empleado_id)));

-- Asistentes de las reuniones de un calendario compartido.
DROP POLICY asistentes_select ON crm.asistentes;
CREATE POLICY asistentes_select ON crm.asistentes FOR SELECT TO authenticated
  USING (crm.is_admin() OR crm.conoce_persona(persona_id) OR crm.reunion_de_equipo(reunion_id));

DROP POLICY personas_select ON crm.personas;
CREATE POLICY personas_select ON crm.personas FOR SELECT TO authenticated
  USING (crm.is_admin() OR crm.conoce_persona(id) OR (crm.puede_bolsa() AND crm.en_bolsa(id))
         OR crm.persona_en_reunion_de_equipo(id));

-- ─────────────────────────────────────────────────────────────────────────────
-- Agenda: la mía (p_equipo NULL) o la de un equipo (las reuniones de los
-- miembros que comparten calendario, más las mías). SECURITY INVOKER: con RLS.
-- «de» = en qué calendarios de los pedidos está la reunión.
-- ─────────────────────────────────────────────────────────────────────────────
DROP FUNCTION crm.agenda(timestamptz, timestamptz);
CREATE FUNCTION crm.agenda(p_desde timestamptz, p_hasta timestamptz, p_equipo uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = crm, public AS $$
  WITH quien AS (
    SELECT auth.uid() AS uid
     WHERE p_equipo IS NULL OR crm.es_miembro(p_equipo)
    UNION
    SELECT m.user_id FROM crm.equipo_miembros m
     WHERE p_equipo IS NOT NULL AND m.equipo_id = p_equipo AND m.comparte_calendario
  ), mias AS (
    SELECT re.reunion_id,
           bool_or(re.organizador AND re.empleado_id = auth.uid()) AS soy_organizador,
           array_agg(re.empleado_id) AS de
      FROM crm.reunion_empleados re
      JOIN quien q ON q.uid = re.empleado_id
     GROUP BY re.reunion_id
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.fecha), '[]'::jsonb)
    FROM (
      SELECT r.id, r.fecha, r.fin, r.todo_el_dia, r.asunto, r.ubicacion, r.url_online,
             r.organizador, r.internos, r.cancelada, r.n_externos,
             m.soy_organizador, m.de,
             (SELECT count(*) FROM crm.notas n WHERE n.reunion_id = r.id) AS n_notas,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object('persona_id', p.id, 'nombre', p.nombre, 'estado', rel.estado)
                                ORDER BY p.nombre)
                 FROM crm.asistentes a
                 JOIN crm.personas p ON p.id = a.persona_id
                 LEFT JOIN crm.relaciones rel ON rel.persona_id = p.id AND rel.empleado_id = auth.uid()
                WHERE a.reunion_id = r.id), '[]'::jsonb) AS externos
        FROM mias m
        JOIN crm.reuniones r ON r.id = m.reunion_id
       WHERE r.fecha < p_hasta
         AND COALESCE(r.fin, r.fecha) > p_desde
    ) x;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Permisos de funciones
-- ─────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION crm.es_miembro(uuid), crm.comparte_calendario(uuid), crm.comparte_contactos(uuid),
  crm.reunion_de_equipo(uuid), crm.persona_en_reunion_de_equipo(uuid),
  crm.agenda(timestamptz, timestamptz, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION crm.es_miembro(uuid), crm.comparte_calendario(uuid), crm.comparte_contactos(uuid),
  crm.reunion_de_equipo(uuid), crm.persona_en_reunion_de_equipo(uuid),
  crm.agenda(timestamptz, timestamptz, uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
