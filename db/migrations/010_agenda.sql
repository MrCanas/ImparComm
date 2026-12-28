-- ImparComm · Agenda tipo Outlook y notas con histórico
-- 1) Reuniones completas (fin, lugar, enlace, organizador, internos) y también
--    las que no tienen externos. Cada reunión sabe en qué calendarios está
--    (crm.reunion_empleados).
-- 2) Notas con autor y fecha, compartidas con quien conoce a la persona: de
--    reunión, de persona o de persona en una reunión. Sustituyen al campo único
--    relaciones.notas (se migra y se deja de usar).
-- 3) No se puede pasar a «clasificada» sin al menos una etiqueta.

-- ─────────────────────────────────────────────────────────────────────────────
-- Reuniones
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE crm.reuniones
  ADD COLUMN fin         timestamptz,
  ADD COLUMN todo_el_dia boolean NOT NULL DEFAULT false,
  ADD COLUMN ubicacion   text,
  ADD COLUMN url_online  text,
  ADD COLUMN organizador jsonb,
  ADD COLUMN internos    jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN cancelada   boolean NOT NULL DEFAULT false;
CREATE INDEX reuniones_fecha_idx ON crm.reuniones (fecha);

-- En qué calendario está cada reunión (sustituye en la práctica a asistentes.empleados[]).
CREATE TABLE crm.reunion_empleados (
  reunion_id  uuid NOT NULL REFERENCES crm.reuniones (id) ON DELETE CASCADE,
  empleado_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  organizador boolean NOT NULL DEFAULT false,
  PRIMARY KEY (reunion_id, empleado_id)
);
CREATE INDEX reunion_empleados_empleado_idx ON crm.reunion_empleados (empleado_id);

INSERT INTO crm.reunion_empleados (reunion_id, empleado_id)
SELECT DISTINCT a.reunion_id, e.uid
  FROM crm.asistentes a, unnest(a.empleados) AS e(uid)
 WHERE EXISTS (SELECT 1 FROM auth.users u WHERE u.id = e.uid)
ON CONFLICT DO NOTHING;

CREATE FUNCTION crm.reunion_visible(p_reunion uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = crm, public AS $$
  SELECT crm.is_admin()
      OR EXISTS (SELECT 1 FROM crm.reunion_empleados
                  WHERE reunion_id = p_reunion AND empleado_id = auth.uid())
      OR EXISTS (SELECT 1 FROM crm.asistentes a
                  WHERE a.reunion_id = p_reunion AND crm.conoce_persona(a.persona_id));
$$;

DROP POLICY reuniones_select ON crm.reuniones;
CREATE POLICY reuniones_select ON crm.reuniones FOR SELECT TO authenticated
  USING (crm.reunion_visible(id));

ALTER TABLE crm.reunion_empleados ENABLE ROW LEVEL SECURITY;
CREATE POLICY reunion_empleados_select ON crm.reunion_empleados FOR SELECT TO authenticated
  USING (empleado_id = auth.uid() OR crm.reunion_visible(reunion_id));
GRANT SELECT ON crm.reunion_empleados TO authenticated;
GRANT ALL ON crm.reunion_empleados TO service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- Notas
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE crm.notas (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  persona_id uuid REFERENCES crm.personas (id) ON DELETE CASCADE,
  -- SET NULL: una nota solo de reunión impide borrar la reunión (las funciones
  -- de limpieza ya no borran reuniones con notas: las marcan canceladas).
  reunion_id uuid REFERENCES crm.reuniones (id) ON DELETE SET NULL,
  autor_id   uuid REFERENCES auth.users (id) ON DELETE SET NULL DEFAULT auth.uid(),
  texto      text NOT NULL CHECK (length(btrim(texto)) > 0 AND length(texto) <= 10000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notas_destino_ck CHECK (persona_id IS NOT NULL OR reunion_id IS NOT NULL)
);
CREATE INDEX notas_persona_idx ON crm.notas (persona_id, created_at DESC);
CREATE INDEX notas_reunion_idx ON crm.notas (reunion_id);

CREATE FUNCTION crm.tg_notas_before() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = crm, public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF auth.role() = 'authenticated' THEN
      NEW.autor_id := auth.uid();
      NEW.created_at := now();
    END IF;
  ELSE
    -- Solo cambia el texto: autor, destino y fecha de alta son fijos.
    NEW.autor_id := OLD.autor_id;
    NEW.persona_id := OLD.persona_id;
    NEW.created_at := OLD.created_at;
    IF auth.role() = 'authenticated' THEN
      NEW.reunion_id := OLD.reunion_id;
    END IF;
  END IF;
  NEW.texto := btrim(NEW.texto);
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
CREATE TRIGGER notas_before
  BEFORE INSERT OR UPDATE ON crm.notas
  FOR EACH ROW EXECUTE FUNCTION crm.tg_notas_before();

ALTER TABLE crm.notas ENABLE ROW LEVEL SECURITY;
-- Compartidas: las de una persona las ve quien la conoce; las de una reunión,
-- quien ve la reunión.
CREATE POLICY notas_select ON crm.notas FOR SELECT TO authenticated
  USING (
    crm.is_admin()
    OR (persona_id IS NOT NULL AND crm.conoce_persona(persona_id))
    OR (persona_id IS NULL AND reunion_id IS NOT NULL AND crm.reunion_visible(reunion_id))
  );
CREATE POLICY notas_insert ON crm.notas FOR INSERT TO authenticated
  WITH CHECK (
    autor_id = auth.uid()
    AND (persona_id IS NULL OR crm.conoce_persona(persona_id) OR crm.is_admin())
    AND (reunion_id IS NULL OR crm.reunion_visible(reunion_id))
  );
CREATE POLICY notas_update ON crm.notas FOR UPDATE TO authenticated
  USING (autor_id = auth.uid() OR crm.is_admin())
  WITH CHECK (autor_id = auth.uid() OR crm.is_admin());
CREATE POLICY notas_delete ON crm.notas FOR DELETE TO authenticated
  USING (autor_id = auth.uid() OR crm.is_admin());

REVOKE ALL ON crm.notas FROM authenticated;
GRANT SELECT, DELETE ON crm.notas TO authenticated;
GRANT INSERT (persona_id, reunion_id, texto) ON crm.notas TO authenticated;
GRANT UPDATE (texto) ON crm.notas TO authenticated;
GRANT ALL ON crm.notas TO service_role;

-- Las notas de siempre (un texto por empleado y persona) pasan al histórico.
INSERT INTO crm.notas (persona_id, autor_id, texto, created_at, updated_at)
SELECT r.persona_id, r.empleado_id, btrim(r.notas), r.updated_at, r.updated_at
  FROM crm.relaciones r
 WHERE NULLIF(btrim(r.notas), '') IS NOT NULL;

-- ─────────────────────────────────────────────────────────────────────────────
-- Captura de reuniones v2: payload completo, también sin externos.
-- p_reunion: { ical_uid, inicio, fin, todo_el_dia, asunto, ubicacion, url_online,
--              organizador {nombre,email}, organizador_es_empleado,
--              internos [{nombre,email}], externos [{nombre,email}] }
-- ─────────────────────────────────────────────────────────────────────────────

-- Un asistente externo: persona, empresa, asistencia y relación del empleado.
-- Devuelve true si la relación es nueva.
CREATE FUNCTION crm.registrar_externo(
  p_empleado uuid,
  p_reunion uuid,
  p_email text,
  p_nombre text,
  p_celebrada timestamptz
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = crm, public AS $$
DECLARE
  v_email text := NULLIF(lower(btrim(p_email)), '');
  v_nombre text := NULLIF(btrim(p_nombre), '');
  v_dominio text;
  v_nombre_empresa text;
  v_empresa uuid;
  v_persona uuid;
  v_insertadas integer;
BEGIN
  IF v_email IS NULL OR position('@' IN v_email) = 0 THEN RETURN false; END IF;
  v_dominio := split_part(v_email, '@', 2);
  IF v_dominio = ANY (crm.dominios_internos()) THEN RETURN false; END IF;

  IF v_nombre IS NULL OR lower(v_nombre) = v_email THEN
    v_nombre := initcap(replace(replace(split_part(v_email, '@', 1), '.', ' '), '_', ' '));
  END IF;

  IF NOT crm.es_dominio_generico(v_dominio) THEN
    SELECT id INTO v_empresa FROM crm.empresas WHERE dominio = v_dominio;
    IF v_empresa IS NULL THEN
      v_nombre_empresa := crm.nombre_empresa_de_dominio(v_dominio);
      INSERT INTO crm.empresas (nombre, dominio)
      VALUES (v_nombre_empresa, v_dominio)
      ON CONFLICT DO NOTHING
      RETURNING id INTO v_empresa;
      IF v_empresa IS NULL THEN
        SELECT id INTO v_empresa FROM crm.empresas
         WHERE dominio = v_dominio OR lower(nombre) = lower(v_nombre_empresa)
         LIMIT 1;
      END IF;
    END IF;
  END IF;

  INSERT INTO crm.personas (nombre, email, empresa_id)
  VALUES (v_nombre, v_email, v_empresa)
  ON CONFLICT (email) WHERE email IS NOT NULL DO UPDATE
    SET empresa_id = COALESCE(crm.personas.empresa_id, EXCLUDED.empresa_id)
  RETURNING id INTO v_persona;

  INSERT INTO crm.asistentes (reunion_id, persona_id, empleados)
  VALUES (p_reunion, v_persona, ARRAY[p_empleado])
  ON CONFLICT (reunion_id, persona_id) DO UPDATE
    SET empleados = ARRAY(SELECT DISTINCT unnest(crm.asistentes.empleados || EXCLUDED.empleados));

  INSERT INTO crm.relaciones (empleado_id, persona_id, estado, origen, ultima_reunion)
  VALUES (p_empleado, v_persona, 'nueva', 'calendario', p_celebrada)
  ON CONFLICT (empleado_id, persona_id) DO NOTHING;
  GET DIAGNOSTICS v_insertadas = ROW_COUNT;

  IF v_insertadas > 0 THEN RETURN true; END IF;
  IF p_celebrada IS NOT NULL THEN
    UPDATE crm.relaciones
       SET ultima_reunion = p_celebrada
     WHERE empleado_id = p_empleado AND persona_id = v_persona
       AND (ultima_reunion IS NULL OR ultima_reunion < p_celebrada);
  END IF;
  RETURN false;
END;
$$;

CREATE FUNCTION crm.registrar_reunion(p_empleado uuid, p_reunion jsonb) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = crm, public AS $$
DECLARE
  v_reunion uuid;
  v_inicio timestamptz := (p_reunion ->> 'inicio')::timestamptz;
  v_externos jsonb := COALESCE(p_reunion -> 'externos', '[]'::jsonb);
  v_celebrada timestamptz;
  v_ext jsonb;
  v_nuevas integer := 0;
BEGIN
  IF NULLIF(p_reunion ->> 'ical_uid', '') IS NULL OR v_inicio IS NULL THEN
    RAISE EXCEPTION 'Reunión sin ical_uid o sin inicio';
  END IF;
  v_celebrada := CASE WHEN v_inicio <= now() THEN v_inicio END;

  INSERT INTO crm.reuniones (ical_uid, fecha, fin, todo_el_dia, asunto, ubicacion, url_online,
                             organizador, internos, n_externos, cancelada)
  VALUES (p_reunion ->> 'ical_uid', v_inicio, (p_reunion ->> 'fin')::timestamptz,
          COALESCE((p_reunion ->> 'todo_el_dia')::boolean, false),
          NULLIF(p_reunion ->> 'asunto', ''), NULLIF(p_reunion ->> 'ubicacion', ''),
          NULLIF(p_reunion ->> 'url_online', ''), p_reunion -> 'organizador',
          COALESCE(p_reunion -> 'internos', '[]'::jsonb), jsonb_array_length(v_externos), false)
  ON CONFLICT (ical_uid) DO UPDATE
    SET fecha = EXCLUDED.fecha, fin = EXCLUDED.fin, todo_el_dia = EXCLUDED.todo_el_dia,
        asunto = EXCLUDED.asunto, ubicacion = EXCLUDED.ubicacion, url_online = EXCLUDED.url_online,
        organizador = EXCLUDED.organizador, internos = EXCLUDED.internos, cancelada = false,
        n_externos = GREATEST(crm.reuniones.n_externos, EXCLUDED.n_externos)
  RETURNING id INTO v_reunion;

  INSERT INTO crm.reunion_empleados (reunion_id, empleado_id, organizador)
  VALUES (v_reunion, p_empleado, COALESCE((p_reunion ->> 'organizador_es_empleado')::boolean, false))
  ON CONFLICT (reunion_id, empleado_id) DO UPDATE SET organizador = EXCLUDED.organizador;

  FOR v_ext IN SELECT * FROM jsonb_array_elements(v_externos) LOOP
    IF crm.registrar_externo(p_empleado, v_reunion, v_ext ->> 'email', v_ext ->> 'nombre', v_celebrada) THEN
      v_nuevas := v_nuevas + 1;
    END IF;
  END LOOP;

  RETURN v_nuevas;
END;
$$;

-- Tras leer bien el calendario de un empleado en una ventana: las reuniones que
-- ya no están en SU calendario dejan de ser suyas.
CREATE FUNCTION crm.quitar_reuniones_empleado(p_empleado uuid, p_desde timestamptz, p_hasta timestamptz, p_vistas text[])
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = crm, public AS $$
DECLARE v_n integer;
BEGIN
  DELETE FROM crm.reunion_empleados re
   USING crm.reuniones r
   WHERE r.id = re.reunion_id
     AND re.empleado_id = p_empleado
     AND r.fecha >= p_desde AND r.fecha < p_hasta
     AND NOT (r.ical_uid = ANY (p_vistas));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

-- Minimización: lo que ya no está en ningún calendario se borra, salvo que
-- tenga notas: entonces queda como cancelada para no perderlas.
CREATE OR REPLACE FUNCTION crm.borrar_reuniones_ausentes(p_desde timestamptz, p_hasta timestamptz, p_vistas text[])
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = crm, public AS $$
DECLARE v_borradas integer;
BEGIN
  UPDATE crm.reuniones r
     SET cancelada = true
   WHERE r.fecha >= p_desde AND r.fecha < p_hasta
     AND NOT (r.ical_uid = ANY (p_vistas))
     AND NOT r.cancelada
     AND EXISTS (SELECT 1 FROM crm.notas n WHERE n.reunion_id = r.id);

  DELETE FROM crm.reuniones r
   WHERE r.fecha >= p_desde AND r.fecha < p_hasta
     AND NOT (r.ical_uid = ANY (p_vistas))
     AND NOT EXISTS (SELECT 1 FROM crm.notas n WHERE n.reunion_id = r.id);
  GET DIAGNOSTICS v_borradas = ROW_COUNT;
  RETURN v_borradas;
END;
$$;

-- Igual que en 005, pero sin borrar reuniones que siguen en algún calendario o
-- que tienen notas.
CREATE OR REPLACE FUNCTION crm.purgar_dominios_internos() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = crm, public AS $$
DECLARE v_personas integer;
BEGIN
  IF auth.role() = 'authenticated' AND NOT crm.is_admin() THEN
    RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501';
  END IF;

  DELETE FROM crm.relaciones r
   USING crm.personas p
   WHERE p.id = r.persona_id
     AND r.origen = 'calendario'
     AND p.zoho_id IS NULL
     AND split_part(p.email, '@', 2) = ANY (crm.dominios_internos());

  DELETE FROM crm.personas p
   WHERE p.zoho_id IS NULL
     AND split_part(p.email, '@', 2) = ANY (crm.dominios_internos())
     AND NOT EXISTS (SELECT 1 FROM crm.relaciones r WHERE r.persona_id = p.id);
  GET DIAGNOSTICS v_personas = ROW_COUNT;

  DELETE FROM crm.empresas e
   WHERE e.dominio = ANY (crm.dominios_internos())
     AND NOT EXISTS (SELECT 1 FROM crm.personas p WHERE p.empresa_id = e.id);

  DELETE FROM crm.reuniones re
   WHERE NOT EXISTS (SELECT 1 FROM crm.asistentes a WHERE a.reunion_id = re.id)
     AND NOT EXISTS (SELECT 1 FROM crm.reunion_empleados e WHERE e.reunion_id = re.id)
     AND NOT EXISTS (SELECT 1 FROM crm.notas n WHERE n.reunion_id = re.id);

  RETURN v_personas;
END;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Agenda del empleado en un rango (con RLS: SECURITY INVOKER).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE FUNCTION crm.agenda(p_desde timestamptz, p_hasta timestamptz) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = crm, public AS $$
  SELECT COALESCE(jsonb_agg(to_jsonb(x) ORDER BY x.fecha), '[]'::jsonb)
    FROM (
      SELECT r.id, r.fecha, r.fin, r.todo_el_dia, r.asunto, r.ubicacion, r.url_online,
             r.organizador, r.internos, r.cancelada, r.n_externos,
             re.organizador AS soy_organizador,
             (SELECT count(*) FROM crm.notas n WHERE n.reunion_id = r.id) AS n_notas,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object('persona_id', p.id, 'nombre', p.nombre, 'estado', rel.estado)
                                ORDER BY p.nombre)
                 FROM crm.asistentes a
                 JOIN crm.personas p ON p.id = a.persona_id
                 LEFT JOIN crm.relaciones rel ON rel.persona_id = p.id AND rel.empleado_id = auth.uid()
                WHERE a.reunion_id = r.id), '[]'::jsonb) AS externos
        FROM crm.reunion_empleados re
        JOIN crm.reuniones r ON r.id = re.reunion_id
       WHERE re.empleado_id = auth.uid()
         AND r.fecha < p_hasta
         AND COALESCE(r.fin, r.fecha) > p_desde
    ) x;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Alta manual: las notas van al histórico (resto idéntico a 001).
-- ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION crm.alta_manual(
  p_nombre text,
  p_email text,
  p_telefono text,
  p_cargo text,
  p_empresa text,
  p_notas text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = crm, public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_email text := NULLIF(lower(trim(p_email)), '');
  v_tel text := NULLIF(trim(p_telefono), '');
  v_empresa_id uuid;
  v_persona_id uuid;
  v_dominio text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
  IF NULLIF(trim(p_nombre), '') IS NULL THEN RAISE EXCEPTION 'El nombre es obligatorio'; END IF;
  IF v_email IS NULL AND v_tel IS NULL THEN
    RAISE EXCEPTION 'Indica al menos un email o un teléfono';
  END IF;

  IF NULLIF(trim(p_empresa), '') IS NOT NULL THEN
    SELECT id INTO v_empresa_id FROM crm.empresas WHERE lower(nombre) = lower(trim(p_empresa));
    IF v_empresa_id IS NULL THEN
      v_dominio := CASE
        WHEN v_email IS NOT NULL AND NOT crm.es_dominio_generico(split_part(v_email, '@', 2))
        THEN split_part(v_email, '@', 2) END;
      IF v_dominio IS NOT NULL AND EXISTS (SELECT 1 FROM crm.empresas WHERE dominio = v_dominio) THEN
        v_dominio := NULL;
      END IF;
      INSERT INTO crm.empresas (nombre, dominio) VALUES (trim(p_empresa), v_dominio)
      RETURNING id INTO v_empresa_id;
    END IF;
  END IF;

  IF v_email IS NOT NULL THEN
    SELECT id INTO v_persona_id FROM crm.personas WHERE email = v_email;
  END IF;

  IF v_persona_id IS NULL THEN
    INSERT INTO crm.personas (nombre, email, telefono, cargo, empresa_id)
    VALUES (trim(p_nombre), v_email, v_tel, NULLIF(trim(p_cargo), ''), v_empresa_id)
    RETURNING id INTO v_persona_id;
  ELSE
    UPDATE crm.personas
       SET telefono   = COALESCE(telefono, v_tel),
           cargo      = COALESCE(cargo, NULLIF(trim(p_cargo), '')),
           empresa_id = COALESCE(empresa_id, v_empresa_id)
     WHERE id = v_persona_id;
  END IF;

  INSERT INTO crm.relaciones (empleado_id, persona_id, estado, origen)
  VALUES (v_uid, v_persona_id, 'nueva', 'manual')
  ON CONFLICT (empleado_id, persona_id) DO UPDATE
    SET estado = CASE WHEN crm.relaciones.estado = 'archivada' THEN 'nueva' ELSE crm.relaciones.estado END;

  IF NULLIF(btrim(p_notas), '') IS NOT NULL THEN
    INSERT INTO crm.notas (persona_id, autor_id, texto) VALUES (v_persona_id, v_uid, btrim(p_notas));
  END IF;

  RETURN v_persona_id;
END;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Categoría siempre coherente: «clasificada» exige una etiqueta visible.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE FUNCTION crm.tg_relaciones_clasificada_ck() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = crm, public AS $$
BEGIN
  IF NEW.estado = 'clasificada' AND OLD.estado IS DISTINCT FROM 'clasificada'
     AND NOT EXISTS (
       SELECT 1 FROM crm.etiquetas_persona ep
         JOIN crm.etiquetas e ON e.id = ep.etiqueta_id
        WHERE ep.persona_id = NEW.persona_id
          AND (e.tipo = 'general' OR e.creador = NEW.empleado_id)) THEN
    RAISE EXCEPTION 'Para clasificar hace falta al menos una etiqueta' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER relaciones_clasificada_ck
  BEFORE UPDATE OF estado ON crm.relaciones
  FOR EACH ROW EXECUTE FUNCTION crm.tg_relaciones_clasificada_ck();

-- ─────────────────────────────────────────────────────────────────────────────
-- Permisos de funciones
-- ─────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION crm.registrar_externo(uuid, uuid, text, text, timestamptz),
  crm.registrar_reunion(uuid, jsonb),
  crm.quitar_reuniones_empleado(uuid, timestamptz, timestamptz, text[]),
  crm.tg_notas_before(), crm.tg_relaciones_clasificada_ck()
  FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION crm.registrar_externo(uuid, uuid, text, text, timestamptz),
  crm.registrar_reunion(uuid, jsonb),
  crm.quitar_reuniones_empleado(uuid, timestamptz, timestamptz, text[])
  TO service_role;
REVOKE ALL ON FUNCTION crm.reunion_visible(uuid), crm.agenda(timestamptz, timestamptz) FROM public, anon;
GRANT EXECUTE ON FUNCTION crm.reunion_visible(uuid), crm.agenda(timestamptz, timestamptz) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
