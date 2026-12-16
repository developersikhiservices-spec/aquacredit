
const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const BillItem = sequelize.define('BillItem', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },

  bill_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'bills',
      key: 'id'
    }
  },

  item_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'items',
      key: 'id'
    }
  },

  business_owner_id: {
    type: DataTypes.INTEGER,
    allowNull: false
  },

  item_name: {
    type: DataTypes.STRING,
    allowNull: false
  },

  barcode: {
    type: DataTypes.STRING,
    allowNull: true
  },

  quantity: {
    type: DataTypes.DECIMAL(15, 3),
    allowNull: false
  },

  unit: {
    type: DataTypes.STRING,
    allowNull: true
  },

  unit_price: {
    type: DataTypes.DECIMAL(15, 2),
    allowNull: false
  },

  gst_value: {
    type: DataTypes.DECIMAL(8, 2),
    allowNull: true
  },

  cess: {
    type: DataTypes.DECIMAL(8, 2),
    allowNull: true
  },

  total_amount: {
    type: DataTypes.DECIMAL(15, 2),
    allowNull: false
  }

}, {
  tableName: 'bill_items',
  timestamps: true,
  indexes: [
    { fields: ['bill_id'] },
    { fields: ['item_id'] },
    { fields: ['business_owner_id'] }
  ]
});

module.exports = BillItem;
