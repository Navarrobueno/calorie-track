import mysql from 'mysql2/promise'
import {readFileSync} from 'node:fs'

export function mysqlOptions(): mysql.ConnectionOptions {
  const env=process.env
  return {
    host:env.DB_HOST,port:Number(env.DB_PORT||3306),user:env.DB_USER,
    password:env.DB_PASSWORD,database:env.DB_NAME,charset:'utf8mb4',
    ssl:env.DB_CA ? {ca:readFileSync(env.DB_CA),rejectUnauthorized:true} : undefined
  }
}

type Value = string | number
export async function connect(file?: string) {
  const pool = file ? null : mysql.createPool({...mysqlOptions(),connectionLimit:8})
  const local = file ? new (await import('node:sqlite')).DatabaseSync(file) : null
  if(local?.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").get()){
    local.exec(`BEGIN;
    ALTER TABLE users RENAME TO TB_USUARIOS;
    ALTER TABLE TB_USUARIOS RENAME COLUMN name TO nome;
    ALTER TABLE TB_USUARIOS RENAME COLUMN hash TO hash_senha;
    ALTER TABLE entries RENAME TO TB_REGISTROS_ALIMENTARES;
    ALTER TABLE TB_REGISTROS_ALIMENTARES RENAME COLUMN user_id TO id_usuario;
    ALTER TABLE TB_REGISTROS_ALIMENTARES RENAME COLUMN meal_date TO data_refeicao;
    ALTER TABLE TB_REGISTROS_ALIMENTARES RENAME COLUMN meal TO refeicao;
    ALTER TABLE TB_REGISTROS_ALIMENTARES RENAME COLUMN food TO alimento;
    ALTER TABLE TB_REGISTROS_ALIMENTARES RENAME COLUMN grams TO quantidade_g;
    ALTER TABLE TB_REGISTROS_ALIMENTARES RENAME COLUMN kcal TO calorias_kcal;
    ALTER TABLE TB_REGISTROS_ALIMENTARES RENAME COLUMN carbs TO carboidratos_g;
    ALTER TABLE TB_REGISTROS_ALIMENTARES RENAME COLUMN protein TO proteinas_g;
    ALTER TABLE TB_REGISTROS_ALIMENTARES RENAME COLUMN fat TO gorduras_g;
    ALTER TABLE weights RENAME TO TB_PESOS;
    ALTER TABLE TB_PESOS RENAME COLUMN user_id TO id_usuario;
    ALTER TABLE TB_PESOS RENAME COLUMN measured_on TO data_pesagem;
    ALTER TABLE TB_PESOS RENAME COLUMN kg TO peso_kg;
    ALTER TABLE password_resets RENAME TO TB_REDEFINICOES_SENHA;
    ALTER TABLE TB_REDEFINICOES_SENHA RENAME COLUMN user_id TO id_usuario;
    ALTER TABLE TB_REDEFINICOES_SENHA RENAME COLUMN digest TO hash_codigo;
    ALTER TABLE TB_REDEFINICOES_SENHA RENAME COLUMN expires TO expira_em_ms;
    ALTER TABLE TB_REDEFINICOES_SENHA RENAME COLUMN previous_hash TO hash_senha_anterior;
    COMMIT;`)
  }
  if(pool){
    const [legacy]=await pool.query<mysql.RowDataPacket[]>("SHOW TABLES LIKE 'users'")
    if(legacy.length) throw Error('Execute migrations/001_portugues.sql antes de iniciar o servidor.')
  }
  async function run(sql: string, args: Value[] = []) {
    if (pool) return (await pool.execute(sql,args))[0] as mysql.ResultSetHeader
    const r = local!.prepare(sql).run(...args)
    return {insertId:Number(r.lastInsertRowid), affectedRows:Number(r.changes)}
  }
  async function rows<T>(sql: string, args: Value[]): Promise<T[]> {
    if (pool) return (await pool.execute(sql,args))[0] as T[]
    return local!.prepare(sql).all(...args) as T[]
  }
  const id = file ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT PRIMARY KEY AUTO_INCREMENT'
  await run(`CREATE TABLE IF NOT EXISTS TB_USUARIOS (
    id ${id}, nome VARCHAR(60) NOT NULL, email VARCHAR(254) UNIQUE NOT NULL,
    hash_senha VARCHAR(100) NOT NULL)`)
  await run(`CREATE TABLE IF NOT EXISTS TB_REGISTROS_ALIMENTARES (
    id ${id}, id_usuario INT NOT NULL, data_refeicao CHAR(10) NOT NULL,
    refeicao VARCHAR(30) NOT NULL, alimento VARCHAR(200) NOT NULL, quantidade_g DOUBLE NOT NULL,
    calorias_kcal DOUBLE NOT NULL, carboidratos_g DOUBLE NOT NULL, proteinas_g DOUBLE NOT NULL, gorduras_g DOUBLE NOT NULL,
    FOREIGN KEY (id_usuario) REFERENCES TB_USUARIOS(id) ON DELETE CASCADE
    ${file ? '' : ', INDEX indice_diario(id_usuario,data_refeicao)'})`)
  await run(`CREATE TABLE IF NOT EXISTS TB_REDEFINICOES_SENHA (
    id_usuario INT PRIMARY KEY, hash_codigo CHAR(64) UNIQUE NOT NULL,
    expira_em_ms BIGINT NOT NULL, hash_senha_anterior VARCHAR(100) NOT NULL,
    FOREIGN KEY (id_usuario) REFERENCES TB_USUARIOS(id) ON DELETE CASCADE)`)
  await run(`CREATE TABLE IF NOT EXISTS TB_PESOS (
    id_usuario INT NOT NULL, data_pesagem CHAR(10) NOT NULL, peso_kg DOUBLE NOT NULL,
    PRIMARY KEY(id_usuario,data_pesagem),
    FOREIGN KEY (id_usuario) REFERENCES TB_USUARIOS(id) ON DELETE CASCADE)`)
  return {run, rows}
}
export type DB = Awaited<ReturnType<typeof connect>>
