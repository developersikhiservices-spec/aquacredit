
const express = require('express');
const { Op } = require('sequelize');

const { Item, sequelize } = require('../models');

const router = express.Router();

// ADD INVENTORY ITEM
router.post('/', async (req, res) => {
  try {
    const {
      userId,
      itemName,
      quantity,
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


// GET ALL INVENTORY ITEMS
router.get('/:userId', async (req, res) => {
  try {
    const { userId } = req.params;

    const items = await Item.findAll({
      where: {
        business_owner_id: userId,
        is_active: true
      },
      order: [['createdAt', 'DESC']]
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
