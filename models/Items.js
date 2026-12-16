
const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Item = sequelize.define('Item', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },

  business_owner_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'users',
      key: 'id'
    }
  },

  itemName: {
    type: DataTypes.STRING,
    allowNull: false
  },

  quantity: {
    type: DataTypes.DECIMAL(15, 3),
    allowNull: false,
    defaultValue: 0
  },

  price: {
    type: DataTypes.DECIMAL(15, 2),
    allowNull: false,
    defaultValue: 0
  },

  mrp: {
    type: DataTypes.DECIMAL(15, 2),
    allowNull: true
  },

  barcode: {
    type: DataTypes.STRING,
    allowNull: true
  },

  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },

  cess: {
    type: DataTypes.DECIMAL(8, 2),
    allowNull: true
  },

  unitValue: {
    type: DataTypes.STRING,
    allowNull: true
  },

  gstValue: {
    type: DataTypes.DECIMAL(8, 2),
    allowNull: true
  },

  rateType: {
    type: DataTypes.STRING,
    allowNull: true
  },

  is_active: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true
  }

}, {
  tableName: 'items',
  timestamps: true,
  indexes: [
    { fields: ['business_owner_id'] },
    { fields: ['barcode'] },
    { fields: ['itemName'] }
  ]
});

module.exports = Item;
