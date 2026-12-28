-- ImparComm · 011 · Clasificar reuniones
--
-- Una reunión se etiqueta con el mismo catálogo que los contactos
-- (crm.etiquetas). Solo añade una tabla: no cambia nada de lo existente,
-- salvo fusionar_etiquetas, que ahora también traslada las de reunión.

CREATE TABLE crm.etiquetas_reunion (
  reunion_id  uuid NOT NULL REFERENCES crm.reuniones (id) ON DELETE CASCADE,
  etiqueta_id uuid NOT NULL REFERENCES crm.etiquetas (id) ON DELETE CASCADE,
  puesta_por  uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (reunion_id, etiqueta_id)
);
CREATE INDEX etiquetas_reunion_etiqueta_idx ON crm.etiquetas_reunion (etiqueta_id);

ALTER TABLE crm.etiquetas_reunion ENABLE ROW LEVEL SECURITY;

-- Igual que etiquetas_persona: las generales las ve quien ve la reunión; las
-- personales, solo su autor.
CREATE POLICY etiquetas_reunion_select ON crm.etiquetas_reunion FOR SELECT TO authenticated
  USING (crm.etiqueta_visible(etiqueta_id) AND crm.reunion_visible(reunion_id));
CREATE POLICY etiquetas_reunion_insert ON crm.etiquetas_reunion FOR INSERT TO authenticated
  WITH CHECK (puesta_por = auth.uid() AND crm.etiqueta_visible(etiqueta_id) AND crm.reunion_visible(reunion_id));
CREATE POLICY etiquetas_reunion_delete ON crm.etiquetas_reunion FOR DELETE TO authenticated
  USING (crm.etiqueta_visible(etiqueta_id) AND crm.reunion_visible(reunion_id));

REVOKE ALL ON crm.etiquetas_reunion FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON crm.etiquetas_reunion TO authenticated;
GRANT ALL ON crm.etiquetas_reunion TO service_role;

-- Al fusionar dos etiquetas, las reuniones etiquetadas con la de origen pasan a
-- la de destino (antes se habrían perdido al borrar la de origen).
CREATE OR REPLACE FUNCTION crm.fusionar_etiquetas(p_origen uuid, p_destino uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = crm, public AS $$
DECLARE v_persona uuid;
BEGIN
  IF NOT crm.is_admin() THEN RAISE EXCEPTION 'No autorizado' USING ERRCODE = '42501'; END IF;
  IF p_origen = p_destino THEN RETURN; END IF;

  INSERT INTO crm.etiquetas_persona (persona_id, etiqueta_id, puesta_por, created_at)
  SELECT persona_id, p_destino, puesta_por, created_at
    FROM crm.etiquetas_persona WHERE etiqueta_id = p_origen
  ON CONFLICT DO NOTHING;

  INSERT INTO crm.etiquetas_reunion (reunion_id, etiqueta_id, puesta_por, created_at)
  SELECT reunion_id, p_destino, puesta_por, created_at
    FROM crm.etiquetas_reunion WHERE etiqueta_id = p_origen
  ON CONFLICT DO NOTHING;

  UPDATE crm.hitos
     SET etiquetas_filtro = array(SELECT DISTINCT unnest(array_replace(etiquetas_filtro, p_origen, p_destino)))
   WHERE p_origen = ANY (etiquetas_filtro);

  DELETE FROM crm.etiquetas WHERE id = p_origen;

  FOR v_persona IN SELECT persona_id FROM crm.etiquetas_persona WHERE etiqueta_id = p_destino LOOP
    PERFORM crm.recalcular_recordatorios(v_persona);
  END LOOP;
END;
$$;
