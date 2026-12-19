-- Executar uma vez no banco existente, com a aplicação parada.
ALTER TABLE users
  RENAME COLUMN name TO nome,
  RENAME COLUMN hash TO hash_senha,
  RENAME TO TB_USUARIOS;
ALTER TABLE entries
  RENAME COLUMN user_id TO id_usuario,
  RENAME COLUMN meal_date TO data_refeicao,
  RENAME COLUMN meal TO refeicao,
  RENAME COLUMN food TO alimento,
  RENAME COLUMN grams TO quantidade_g,
  RENAME COLUMN kcal TO calorias_kcal,
  RENAME COLUMN carbs TO carboidratos_g,
  RENAME COLUMN protein TO proteinas_g,
  RENAME COLUMN fat TO gorduras_g,
  RENAME INDEX diary TO indice_diario,
  RENAME TO TB_REGISTROS_ALIMENTARES;
ALTER TABLE weights
  RENAME COLUMN user_id TO id_usuario,
  RENAME COLUMN measured_on TO data_pesagem,
  RENAME COLUMN kg TO peso_kg,
  RENAME TO TB_PESOS;
ALTER TABLE password_resets
  RENAME COLUMN user_id TO id_usuario,
  RENAME COLUMN digest TO hash_codigo,
  RENAME COLUMN expires TO expira_em_ms,
  RENAME COLUMN previous_hash TO hash_senha_anterior,
  RENAME INDEX digest TO hash_codigo,
  RENAME TO TB_REDEFINICOES_SENHA;
