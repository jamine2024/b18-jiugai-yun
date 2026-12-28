'use strict';

// 演示账号（密码统一 b18demo，README 写明）—— 仅演示用，不是真实账号体系。
const crypto = require('node:crypto');
const { hashPassword } = require('./auth');

const DEMO_PASSWORD = 'b18demo';
const USERS = [
  { username: 'customer', role: 'customer', name: '王女士' },
  { username: 'sales', role: 'sales', name: '李顾问' },
  { username: 'manager', role: 'manager', name: '张工' },
  { username: 'admin', role: 'admin', name: '管理员' }
];

function seed(db) {
  const now = Date.now();
  const find = db.prepare('SELECT id FROM users WHERE username = ?');
  const insert = db.prepare('INSERT INTO users(username, password_hash, salt, role, name, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  USERS.forEach((u) => {
    if (find.get(u.username)) return;
    const salt = crypto.randomBytes(8).toString('hex');
    insert.run(u.username, hashPassword(salt, DEMO_PASSWORD), salt, u.role, u.name, now);
  });
  // 客户账号预置一张空订单（未下单时 code 为 null）
  const customer = db.prepare("SELECT id FROM users WHERE username = 'customer'").get();
  if (customer) {
    const has = db.prepare('SELECT id FROM orders WHERE owner_id = ?').get(customer.id);
    if (!has) db.prepare('INSERT INTO orders(code, owner_id, storage_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(null, customer.id, '{}', now, now);
  }
  return USERS.map((u) => Object.assign({ password: DEMO_PASSWORD }, u));
}

module.exports = { DEMO_PASSWORD, USERS, seed };
