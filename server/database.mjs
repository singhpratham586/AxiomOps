import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'

export class Database {
  constructor(path) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
    this.db = new DatabaseSync(path)
    this.db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=2000; PRAGMA journal_mode=WAL')
    this.statements = new Map()
    this.transaction(() => {
      const { user_version } = this.get('PRAGMA user_version')
      if (!user_version) this.db.exec(readFileSync(new URL('./001_initial.sql', import.meta.url), 'utf8'))
      else if (user_version !== 1) throw new Error('Unknown demo schema version')
    })
  }
  statement(sql) {
    if (!this.statements.has(sql)) this.statements.set(sql, this.db.prepare(sql))
    return this.statements.get(sql)
  }
  all(sql, ...args) {
    return this.statement(sql).all(...args)
  }
  get(sql, ...args) {
    return this.statement(sql).get(...args)
  }
  run(sql, ...args) {
    return this.statement(sql).run(...args)
  }
  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      this.db.exec('COMMIT')
      return result
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
  }
  close() {
    this.db.close()
  }
}
