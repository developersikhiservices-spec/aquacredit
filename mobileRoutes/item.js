
const express = require('express');
const { Op } = require('sequelize');
const { Item,BillItem, Bill, sequelize } = require('../models');

const router = express.Router();

// ADD INVENTORY ITEM
router.post('/', async (req, res) => {
  try {
    const {
      userId,
      itemName,
      quantity,
      category,
      purchase_price,
      low_stock_threshold,
      price,
      mrp,
      barcode,
      description,
      cess,
      unitValue,
      gstValue,
      rateType
    } = req.body;

    if (!userId || !itemName) {
      return res.status(400).json({
        error: 'User ID and item name are required'
      });
    }

    const item = await Item.create({
      business_owner_id: userId,
      itemName,
      quantity: quantity ?? 0,
      price: price ?? 0,
      mrp,
      category,
      purchase_price,
      low_stock_threshold,
      barcode,
      description,
      cess,
      unitValue,
      gstValue,
      rateType
    });

    return res.status(201).json({
      message: 'Inventory item added successfully',
      item
    });

  } catch (error) {
    console.error('Add inventory error:', error);

    return res.status(500).json({
      error: 'Internal server error'
    });
  }
});

router.get('/dashboard', async (req, res) => {

  try {
    const {
      userId,
      search = '',
      filter = 'all',
      page = 1,
      limit = 20
    } = req.query;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: 'User ID is required'
      });
    }

    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const limitNumber = Math.min(
      100,
      Math.max(1, parseInt(limit, 10) || 20)
    );

    const offset = (pageNumber - 1) * limitNumber;

    // Base condition
    const baseWhere = {
      business_owner_id: userId,
      is_active: true
    };

    // Fetch all inventory records for dashboard statistics
    const allItems = await Item.findAll({
      where: baseWhere,
      attributes: [
        'id',
        'quantity',
        'purchase_price',
        'low_stock_threshold'
      ],
      raw: true
    });

    // Calculate dashboard statistics
    let totalStockValue = 0;
    let totalProducts = allItems.length;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    allItems.forEach(item => {
      const quantity = Number(item.quantity || 0);
      const purchasePrice = Number(item.purchase_price || 0);
      const threshold = Number(item.low_stock_threshold || 5);

      totalStockValue += quantity * purchasePrice;

      if (quantity <= 0) {
        outOfStockCount++;
      } else if (quantity <= threshold) {
        lowStockCount++;
      }
    });

    // Search condition
    const where = { ...baseWhere };

    if (search.trim()) {
      where[Op.or] = [
        { itemName: { [Op.like]: `%${search.trim()}%` } },
        { sku: { [Op.like]: `%${search.trim()}%` } },
        { barcode: { [Op.like]: `%${search.trim()}%` } },
        { category: { [Op.like]: `%${search.trim()}%` } }
      ];
    }

    // Stock filters
    if (filter === 'in_stock') {
      where.quantity = {
        [Op.gt]: 0
      };

      where[Op.and] = [
        {
          quantity: {
            [Op.gt]: 0
          }
        },
        {
          quantity: {
            [Op.gt]: Item.sequelize.col('low_stock_threshold')
          }
        }
      ];
    }

    else if (filter === 'low_stock') {
      where[Op.and] = [
        {
          quantity: {
            [Op.gt]: 0
          }
        },
        {
          quantity: {
            [Op.lte]: Item.sequelize.col('low_stock_threshold')
          }
        }
      ];
    }

    else if (filter === 'out_of_stock') {
      where.quantity = {
        [Op.lte]: 0
      };
    }

    else if (filter !== 'all') {
      return res.status(400).json({
        success: false,
        message: 'Invalid inventory filter'
      });
    }

    // Fetch products
    const { count, rows } = await Item.findAndCountAll({
      where,
      attributes: [
        'id',
        'sku',
        'itemName',
        'category',
        'quantity',
        'purchase_price',
        'price',
        'mrp',
        'low_stock_threshold',
        'barcode',
        'unitValue',
        'gstValue',
        'cess',
        'description'
      ],
      order: [['id', 'DESC']],
      limit: limitNumber,
      offset
    });

    // Add calculated stock status
    const products = rows.map(item => {
      const data = item.toJSON();

      const quantity = Number(data.quantity || 0);
      const threshold = Number(data.low_stock_threshold || 5);

      let stockStatus = 'in_stock';

      if (quantity <= 0) {
        stockStatus = 'out_of_stock';
      } else if (quantity <= threshold) {
        stockStatus = 'low_stock';
      }

      return {
        ...data,
        quantity,
        purchase_price: Number(data.purchase_price || 0),
        selling_price: Number(data.price || 0),
        stock_value:
          quantity * Number(data.purchase_price || 0),
        stock_status: stockStatus
      };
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

      filters: {
        search,
        filter
      },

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
      where: {
        business_owner_id: userId,
        is_active: true
      }
    });

    return res.json({
      items
    });

  } catch (error) {
    console.error('Fetch inventory error:', error);

    return res.status(500).json({
      error: 'Internal server error'
    });
  }
});

// GET SINGLE ITEM
router.get('/single/:id/:userId', async (req, res) => {
  try {
    const { id, userId } = req.params;

    const item = await Item.findOne({
      where: {
        id,
        business_owner_id: userId
      }
    });

    if (!item) {
      return res.status(404).json({
        error: 'Item not found'
      });
    }

    return res.json({ item });

  } catch (error) {
    return res.status(500).json({
      error: 'Internal server error'
    });
  }
});

router.get('/history/:itemId/:userId', async (req, res) => {
  try {
    const { itemId, userId } = req.params;

    const history = await BillItem.findAll({
      where: {
        item_id: itemId,
        business_owner_id: userId
      },
      include: [
        {
          model: Bill,
          as: 'bill',
          attributes: [
            'id',
            'bill_id',
            'bill_type',
            'bill_date',
            'payment_status',
            'amount',
            'customer_id',
            'supplier_id'
          ]
        }
      ]
    });

    const totalQuantityUsed = history.reduce(
      (total, record) => total + Number(record.quantity),
      0
    );

    return res.json({
      message: 'Item usage history fetched successfully',
      totalRecords: history.length,
      totalQuantityUsed,
      history
    });

  } catch (error) {
    console.error('Item history error:', error);

    return res.status(500).json({
      error: 'Internal server error'
    });
  }
});

// UPDATE ITEM DETAILS
router.put('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { userId, ...updateData } = req.body;

    const item = await Item.findOne({
      where: {
        id,
        business_owner_id: userId
      }
    });

    if (!item) {
      return res.status(404).json({
        error: 'Item not found'
      });
    }

    // Do not allow direct stock changes through this endpoint.
    // Use a dedicated stock adjustment endpoint instead.
    delete updateData.quantity;
    delete updateData.business_owner_id;

    await item.update(updateData);

    return res.json({
      message: 'Inventory item updated successfully',
      item
    });

  } catch (error) {
    console.error('Update inventory error:', error);

    return res.status(500).json({
      error: 'Internal server error'
    });
  }
});


// ADD OR REMOVE STOCK MANUALLY
router.patch('/:id/stock', async (req, res) => {
  const t = await sequelize.transaction();

  try {
    const { id } = req.params;
    const { userId, quantity, operation } = req.body;

    if (
      !userId ||
      !Number.isFinite(Number(quantity)) ||
      Number(quantity) <= 0 ||
      !['add', 'remove'].includes(operation)
    ) {
      await t.rollback();

      return res.status(400).json({
        error: 'Invalid stock adjustment'
      });
    }

    const item = await Item.findOne({
      where: {
        id,
        business_owner_id: userId
      },
      transaction: t,
      lock: t.LOCK.UPDATE
    });

    if (!item) {
      await t.rollback();

      return res.status(404).json({
        error: 'Item not found'
      });
    }

    const currentStock = Number(item.quantity);
    const change = Number(quantity);

    const newStock =
      operation === 'add'
        ? currentStock + change
        : currentStock - change;

    if (newStock < 0) {
      await t.rollback();

      return res.status(400).json({
        error: 'Insufficient stock'
      });
    }

    await item.update(
      { quantity: newStock },
      { transaction: t }
    );

    await t.commit();

    return res.json({
      message: 'Stock updated successfully',
      item
    });

  } catch (error) {
    if (!t.finished) await t.rollback();

    console.error('Stock update error:', error);

    return res.status(500).json({
      error: 'Internal server error'
    });
  }
});


// SOFT DELETE ITEM
router.delete('/:id/:userId', async (req, res) => {
  try {
    const { id, userId } = req.params;

    const item = await Item.findOne({
      where: {
        id,
        business_owner_id: userId
      }
    });

    if (!item) {
      return res.status(404).json({
        error: 'Item not found'
      });
    }

    await item.update({
      is_active: false
    });

    return res.json({
      message: 'Inventory item deactivated successfully'
    });

  } catch (error) {
    console.error('Delete item error:', error);

    return res.status(500).json({
      error: 'Internal server error'
    });
  }
});

module.exports = router;
