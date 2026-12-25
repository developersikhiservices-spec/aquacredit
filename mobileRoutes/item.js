// routes/items.js
const express = require('express');
const { Op } = require('sequelize');
const { Item, BillItem, Bill, StockLedger, sequelize } = require('../models');

const router = express.Router();

/* ------------------------------------------------------------------ */
/* Helper: stock status + color stripe (Green/Yellow/Red)             */
/* ------------------------------------------------------------------ */
function withStockMeta(item) {
  const data = item.toJSON ? item.toJSON() : item;
  const quantity = Number(data.quantity || 0);
  const threshold = Number(data.low_stock_threshold || 5);

  let stockStatus = 'in_stock';
  let colorStripe = 'green';

  if (quantity <= 0) {
    stockStatus = 'out_of_stock';
    colorStripe = 'red';
  } else if (quantity <= threshold) {
    stockStatus = 'low_stock';
    colorStripe = 'yellow';
  }

  return {
    ...data,
    quantity,
    purchase_price: Number(data.purchase_price || 0),
    selling_price: Number(data.price || 0),
    stock_value: quantity * Number(data.purchase_price || 0),
    stock_status: stockStatus,
    color_stripe: colorStripe
  };
}

/* ================================================================== */
/* SCREEN 3 — ADD PRODUCT (with duplicate prevention + priority)      */
/* ================================================================== */

// Auto-suggest existing items to prevent duplicates
router.get('/suggest', async (req, res) => {
  try {
    const { query, userId } = req.query;
    if (!query || !userId) return res.json({ suggestions: [] });

    const items = await Item.findAll({
      where: {
        business_owner_id: userId,
        [Op.or]: [
          { itemName: { [Op.like]: `%${query}%` } },
          { sku: { [Op.like]: `%${query}%` } }
        ]
      },
      attributes: ['id', 'itemName', 'sku', 'packagingSize', 'unitValue'],
      limit: 5
    });

    return res.json({ suggestions: items });
  } catch (error) {
    console.error('Suggest error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// ADD INVENTORY ITEM (Screen 3)
router.post('/', async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const {
      userId,
      itemName,
      quantity,
      category,
      purchase_price,
      low_stock_threshold,
      price,
      sku,
      description,
      cess,
      unitValue,
      gstValue,
      packagingSize,
      mrp,
      priorityNum
    } = req.body;

    if (!userId || !itemName) {
      await t.rollback();
      return res.status(400).json({ error: 'User ID and item name are required' });
    }

    // Duplicate prevention (by SKU / item code)
    if (sku) {
      const duplicate = await Item.findOne({
        where: { business_owner_id: userId, sku },
        transaction: t
      });
      if (duplicate) {
        await t.rollback();
        return res.status(409).json({ error: 'Duplicate item code (SKU) already exists' });
      }
    }

    const item = await Item.create({
      business_owner_id: userId,
      itemName,
      quantity: quantity ?? 0,
      price: price ?? 0,
      mrp,
      category,
      sku,
      packagingSize,
      purchase_price,
      low_stock_threshold,
      description,
      cess,
      unitValue,
      gstValue,
      priorityNum: priorityNum ?? 500
    }, { transaction: t });

    // Initial ledger entry (Product Addition Created)
    await StockLedger.create({
      item_id: item.id,
      business_owner_id: userId,
      action: 'CREATED',
      quantity_change: Number(quantity ?? 0),
      balance_after: Number(quantity ?? 0),
      person_name: req.body.personName || 'Admin',
      note: 'Product Addition Created'
    }, { transaction: t });

    await t.commit();

    return res.status(201).json({
      message: 'Inventory item added successfully',
      item
    });
  } catch (error) {
    if (!t.finished) await t.rollback();
    console.error('Add inventory error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

/* ================================================================== */
/* SCREEN 1 — STOCK BOOK (HOME)                                       */
/* ================================================================== */

router.get('/dashboard', async (req, res) => {
  try {
    const {
      userId,
      search = '',
      filter = 'all',
      category = '',
      sortBy = 'priority_high_low', // name_az | name_za | priority_high_low | priority_low_high | low_stock
      includeArchived = 'false',
      page = 1,
      limit = 20
    } = req.query;

    if (!userId) {
      return res.status(400).json({ success: false, message: 'User ID is required' });
    }

    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const limitNumber = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const offset = (pageNumber - 1) * limitNumber;

    const baseWhere = { business_owner_id: userId };

    // Active items only unless archived requested
    if (includeArchived !== 'true') baseWhere.is_active = true;

    // Dashboard stats from active items
    const allItems = await Item.findAll({
      where: { business_owner_id: userId, is_active: true },
      attributes: ['id', 'quantity', 'purchase_price', 'low_stock_threshold'],
      raw: true
    });

    let totalStockValue = 0;
    const totalProducts = allItems.length;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    allItems.forEach(item => {
      const quantity = Number(item.quantity || 0);
      const purchasePrice = Number(item.purchase_price || 0);
      const threshold = Number(item.low_stock_threshold || 5);

      totalStockValue += quantity * purchasePrice;

      if (quantity <= 0) outOfStockCount++;
      else if (quantity <= threshold) lowStockCount++;
    });

    // Build filters
    const where = { ...baseWhere };

    if (search.trim()) {
      where[Op.or] = [
        { itemName: { [Op.like]: `%${search.trim()}%` } },
        { sku: { [Op.like]: `%${search.trim()}%` } },
        { category: { [Op.like]: `%${search.trim()}%` } }
      ];
    }

    if (category && category !== 'All Items') where.category = category;

    if (filter === 'in_stock') {
      where[Op.and] = [
        { quantity: { [Op.gt]: 0 } },
        { quantity: { [Op.gt]: Item.sequelize.col('low_stock_threshold') } }
      ];
    } else if (filter === 'low_stock') {
      where[Op.and] = [
        { quantity: { [Op.gt]: 0 } },
        { quantity: { [Op.lte]: Item.sequelize.col('low_stock_threshold') } }
      ];
    } else if (filter === 'out_of_stock') {
      where.quantity = { [Op.lte]: 0 };
    } else if (filter !== 'all') {
      return res.status(400).json({ success: false, message: 'Invalid inventory filter' });
    }

    // Sorting
    let order = [['priorityNum', 'DESC'], ['id', 'DESC']];
    if (sortBy === 'name_az') order = [['itemName', 'ASC']];
    else if (sortBy === 'name_za') order = [['itemName', 'DESC']];
    else if (sortBy === 'priority_high_low') order = [['priorityNum', 'DESC']];
    else if (sortBy === 'priority_low_high') order = [['priorityNum', 'ASC']];
    else if (sortBy === 'low_stock') order = [['quantity', 'ASC']];

    const { count, rows } = await Item.findAndCountAll({
      where,
      attributes: [
        'id', 'sku', 'itemName', 'category', 'quantity', 'purchase_price',
        'price', 'mrp', 'low_stock_threshold', 'unitValue', 'gstValue',
        'cess', 'description', 'packagingSize', 'priorityNum', 'is_active'
      ],
      order,
      limit: limitNumber,
      offset
    });

    const products = rows.map(withStockMeta);

    // Category tabs
    const categories = await Item.findAll({
      where: { business_owner_id: userId, is_active: true, category: { [Op.ne]: null } },
      attributes: [[Item.sequelize.fn('DISTINCT', Item.sequelize.col('category')), 'category']],
      raw: true
    });

    return res.status(200).json({
      success: true,
      message: 'Inventory dashboard fetched successfully',
      dashboard: {
        totalStockValue: Number(totalStockValue.toFixed(2)),
        totalProducts,
        lowStockCount,
        outOfStockCount
      },
      categories: categories.map(c => c.category).filter(Boolean),
      filters: { search, filter, category, sortBy },
      pagination: {
        currentPage: pageNumber,
        limit: limitNumber,
        totalItems: count,
        totalPages: Math.ceil(count / limitNumber)
      },
      products
    });
  } catch (error) {
    console.error('Inventory dashboard error:', error);
    return res.status(500).json({
      success: false,
      message: 'Failed to fetch inventory dashboard',
      error: error.message
    });
  }
});

// GET ALL INVENTORY ITEMS
router.get('/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const items = await Item.findAll({
      where: { business_owner_id: userId, is_active: true },
      order: [['priorityNum', 'DESC']]
    });
    return res.json({ items: items.map(withStockMeta) });
  } catch (error) {
    console.error('Fetch inventory error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// GET SINGLE ITEM
router.get('/single/:id/:userId', async (req, res) => {
  try {
    const { id, userId } = req.params;
    const item = await Item.findOne({ where: { id, business_owner_id: userId } });
    if (!item) return res.status(404).json({ error: 'Item not found' });
    return res.json({ item: withStockMeta(item) });
  } catch (error) {
    return res.status(500).json({ error: 'Internal server error' });
  }
});

/* ================================================================== */
/* SCREEN 2 — PRODUCT DETAILS                                         */
/* ================================================================== */

// Update pricing (non-stock, non-immutable fields)
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { userId, ...updateData } = req.body;

    const item = await Item.findOne({ where: { id, business_owner_id: userId } });
    if (!item) return res.status(404).json({ error: 'Item not found' });

    // Archived items are non-editable
    if (!item.is_active) {
      return res.status(400).json({ error: 'Archived items cannot be edited' });
    }

    // Immutable per wireframe: quantity, itemName, sku, unitValue, business_owner_id
    delete updateData.quantity;
    delete updateData.itemName;
    delete updateData.sku;
    delete updateData.unitValue;
    delete updateData.business_owner_id;

    await item.update(updateData);
    return res.json({ message: 'Inventory item updated successfully', item });
  } catch (error) {
    console.error('Update inventory error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

/* ------------------------------------------------------------------ */
/* Stock history with Filter-1 (date) & Filter-2 (action)             */
/* ------------------------------------------------------------------ */
router.get('/history/:itemId/:userId', async (req, res) => {
  try {
    const { itemId, userId } = req.params;
    const { timeRange, actionType, startDate, endDate } = req.query;

    const where = { item_id: itemId, business_owner_id: userId };

    // Filter-1: this_month / this_week / 3_months / custom
    const now = new Date();
    if (timeRange === 'this_month') {
      where.date = { [Op.gte]: new Date(now.getFullYear(), now.getMonth(), 1) };
    } else if (timeRange === 'this_week') {
      const startOfWeek = new Date(now);
      startOfWeek.setDate(now.getDate() - now.getDay());
      where.date = { [Op.gte]: startOfWeek };
    } else if (timeRange === '3_months') {
      const threeMonthsAgo = new Date(now);
      threeMonthsAgo.setMonth(now.getMonth() - 3);
      where.date = { [Op.gte]: threeMonthsAgo };
    } else if (timeRange === 'custom' && startDate && endDate) {
      where.date = { [Op.between]: [new Date(startDate), new Date(endDate)] };
    }

    // Filter-2: added | debited | removed | damaged | returned
    if (actionType === 'added') {
      where.quantity_change = { [Op.gt]: 0 };
    } else if (actionType === 'debited') {
      where.quantity_change = { [Op.lt]: 0 };
    } else if (actionType && actionType !== 'all') {
      where.action = actionType.toUpperCase();
    }

    const history = await StockLedger.findAll({
      where,
      order: [['date', 'DESC']]
    });

    // Keep existing bill history for backward compatibility if needed
    const billHistory = await BillItem.findAll({
      where: { item_id: itemId, business_owner_id: userId },
      include: [{
        model: Bill,
        as: 'bill',
        attributes: ['id', 'bill_id', 'bill_type', 'bill_date', 'payment_status', 'amount', 'customer_id', 'supplier_id']
      }]
    });

    const totalQuantityUsed = billHistory.reduce((t, r) => t + Number(r.quantity), 0);

    return res.json({
      message: 'Item history fetched successfully',
      totalRecords: history.length,
      totalQuantityUsed,
      ledgerHistory: history,
      history: billHistory
    });
  } catch (error) {
    console.error('Item history error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

/* ------------------------------------------------------------------ */
/* ADD / REMOVE / DAMAGED / RETURNED STOCK (creates ledger entries)   */
/* ------------------------------------------------------------------ */
router.patch('/:id/stock', async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const {
      userId,
      quantity,
      operation,       // 'add' | 'remove'
      action,          // optional: ADDED | REMOVED | DAMAGED | RETURNED | DEBITED
      personName,
      note
    } = req.body;

    if (
      !userId ||
      !Number.isFinite(Number(quantity)) ||
      Number(quantity) <= 0 ||
      !['add', 'remove'].includes(operation)
    ) {
      await t.rollback();
      return res.status(400).json({ error: 'Invalid stock adjustment' });
    }

    const item = await Item.findOne({
      where: { id, business_owner_id: userId },
      transaction: t,
      lock: t.LOCK.UPDATE
    });

    if (!item) {
      await t.rollback();
      return res.status(404).json({ error: 'Item not found' });
    }
    if (!item.is_active) {
      await t.rollback();
      return res.status(400).json({ error: 'Archived items cannot be modified' });
    }

    const currentStock = Number(item.quantity);
    const change = Number(quantity);
    const newStock = operation === 'add' ? currentStock + change : currentStock - change;

    if (newStock < 0) {
      await t.rollback();
      return res.status(400).json({ error: 'Insufficient stock' });
    }

    await item.update({ quantity: newStock }, { transaction: t });

    const ledgerAction =
      action ||
      (operation === 'add' ? 'ADDED' : 'REMOVED');

    await StockLedger.create({
      item_id: item.id,
      business_owner_id: userId,
      action: ledgerAction,
      quantity_change: operation === 'add' ? change : -change,
      balance_after: newStock,
      person_name: personName || 'Admin',
      note: note || `${ledgerAction} stock`
    }, { transaction: t });

    await t.commit();

    return res.json({
      message: 'Stock updated successfully',
      item: withStockMeta(item)
    });
  } catch (error) {
    if (!t.finished) await t.rollback();
    console.error('Stock update error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

/* ------------------------------------------------------------------ */
/* ARCHIVE ITEM (wireframe: stock must be 0, record kept, read-only)  */
/* ------------------------------------------------------------------ */
router.patch('/:id/archive', async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const { id } = req.params;
    const { userId, personName } = req.body;

    const item = await Item.findOne({
      where: { id, business_owner_id: userId },
      transaction: t,
      lock: t.LOCK.UPDATE
    });

    if (!item) {
      await t.rollback();
      return res.status(404).json({ error: 'Item not found' });
    }

    if (Number(item.quantity) !== 0) {
      await t.rollback();
      return res.status(400).json({
        error: 'Cannot archive. Stock must be 0 first.'
      });
    }

    await item.update({ is_active: false }, { transaction: t });

    await StockLedger.create({
      item_id: item.id,
      business_owner_id: userId,
      action: 'ARCHIVED',
      quantity_change: 0,
      balance_after: 0,
      person_name: personName || 'Admin',
      note: 'Product Archived'
    }, { transaction: t });

    await t.commit();

    return res.json({ message: 'Item archived successfully (record kept, non-editable)', item });
  } catch (error) {
    if (!t.finished) await t.rollback();
    console.error('Archive error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

/* ------------------------------------------------------------------ */
/* SOFT DELETE ITEM (existing behavior kept)                          */
/* ------------------------------------------------------------------ */
router.delete('/:id/:userId', async (req, res) => {
  try {
    const { id, userId } = req.params;
    const item = await Item.findOne({ where: { id, business_owner_id: userId } });
    if (!item) return res.status(404).json({ error: 'Item not found' });

    await item.update({ is_active: false });
    return res.json({ message: 'Inventory item deactivated successfully' });
  } catch (error) {
    console.error('Delete item error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;