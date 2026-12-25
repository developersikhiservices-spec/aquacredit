// models/StockLedger.js
const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const StockLedger = sequelize.define('StockLedger', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },

  item_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'items', key: 'id' }
  },
  business_owner_id: { type: DataTypes.INTEGER, allowNull: false },

  action: {
    type: DataTypes.ENUM(
      'CREATED', 'ADDED', 'REMOVED', 'DAMAGED', 'RETURNED', 'DEBITED', 'ARCHIVED'
    ),
    allowNull: false
  },

  quantity_change: { type: DataTypes.DECIMAL(15, 3), allowNull: false }, // +700 / -200
  balance_after: { type: DataTypes.DECIMAL(15, 3), allowNull: false },   // e.g. 1200

  person_name: { type: DataTypes.STRING, allowNull: true, defaultValue: 'System' }, // Suresh / Kiran
  note: { type: DataTypes.TEXT, allowNull: true },
  date: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  reference_type: { type: DataTypes.STRING, allowNull: true }, // 'transaction' | 'bill'
  reference_id:   { type: DataTypes.INTEGER, allowNull: true }
}, {
  tableName: 'stock_ledgers',
  timestamps: true,
  indexes: [
    { fields: ['item_id'] },
    { fields: ['business_owner_id'] },
    { fields: ['date'] },
    { fields: ['action'] }
  ]
});

module.exports = StockLedger;