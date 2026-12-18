import { createApiHandler } from "../../../utils/apiHandler";
import { ALL_VENDORS } from "../../../utils/constants";

/**
 * Transactions CRUD by ID
 * 
 * GET /api/transactions/[id] - Get single transaction
 * PUT /api/transactions/[id] - Update transaction (category, price, name, date, notes, favorite)
 * DELETE /api/transactions/[id] - Delete transaction
 * 
 * ID format: identifier|vendor (e.g., "txn123|visaCal")
 */
const handler = createApiHandler({
  validate: (req) => {
    if (!['GET', 'DELETE', 'PUT'].includes(req.method)) {
      return "Only GET, DELETE, and PUT methods are allowed";
    }
    if (!req.query.id) {
      return "ID parameter is required";
    }
    if (req.method === 'PUT' &&
      req.body?.price === undefined &&
      req.body?.category === undefined &&
      req.body?.is_favorite === undefined &&
      req.body?.notes === undefined &&
      req.body?.name === undefined &&
      req.body?.date === undefined) {
      return "Either price, category, name, date, favoriting status, or notes are required for updates";
    }
    if (req.method === 'PUT' && req.body?.name !== undefined &&
      (typeof req.body.name !== 'string' || !req.body.name.trim() || req.body.name.trim().length > 100)) {
      return "name must be a non-empty string of up to 100 characters";
    }
    if (req.method === 'PUT' && req.body?.date !== undefined &&
      (typeof req.body.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(req.body.date) || isNaN(new Date(req.body.date).getTime()))) {
      return "date must be in YYYY-MM-DD format";
    }
    if (req.method === 'PUT' && req.body?.price !== undefined && !Number.isFinite(Number(req.body.price))) {
      return "price must be a number";
    }
  },
  query: async (req) => {
    const { id } = req.query;
    const [identifier, vendor] = id.split('|');

    if (!identifier || !vendor) {
      throw new Error('Invalid ID format. Expected: identifier|vendor');
    }

    // Validate vendor against known vendors (plus 'manual' for user-created transactions)
    const validVendors = [...ALL_VENDORS, 'manual'];
    if (!validVendors.includes(vendor)) {
      throw new Error('Invalid vendor');
    }

    if (req.method === 'GET') {
      return {
        sql: `
          SELECT 
            identifier,
            vendor,
            date,
            name,
            price,
            category,
            type,
            processed_date,
            original_amount,
            original_currency,
            charged_currency,
            memo,
            status,
            installments_number,
            installments_total,
            account_number,
            category_source,
            rule_matched,
            transaction_type,
            is_favorite,
            notes
          FROM transactions 
          WHERE identifier = $1 AND vendor = $2
        `,
        params: [identifier, vendor]
      };
    }

    if (req.method === 'DELETE') {
      return {
        sql: `
          DELETE FROM transactions 
          WHERE identifier = $1 AND vendor = $2
        `,
        params: [identifier, vendor]
      };
    }

    // PUT method for updating various fields
    const updates = [];
    const params = [identifier, vendor];
    let paramIndex = 3;

    if (req.body.price !== undefined) {
      updates.push(`price = $${paramIndex}`);
      params.push(req.body.price);
      paramIndex++;
    }

    if (req.body.category !== undefined) {
      updates.push(`category = $${paramIndex}`);
      params.push(req.body.category);
      paramIndex++;

      // Mark as manually edited
      updates.push(`category_source = 'cache'`);
    }

    if (req.body.is_favorite !== undefined) {
      updates.push(`is_favorite = $${paramIndex}`);
      params.push(req.body.is_favorite);
      paramIndex++;
    }

    if (req.body.name !== undefined) {
      updates.push(`name = $${paramIndex}`);
      params.push(req.body.name.trim());
      paramIndex++;
    }

    if (req.body.date !== undefined) {
      updates.push(`date = $${paramIndex}`);
      params.push(req.body.date);
      paramIndex++;
    }

    if (req.body.notes !== undefined) {
      updates.push(`notes = $${paramIndex}`);
      params.push(req.body.notes);
      paramIndex++;
    }

    return {
      sql: `
        UPDATE transactions 
        SET ${updates.join(', ')}
        WHERE identifier = $1 AND vendor = $2
      `,
      params: params
    };
  },
  transform: (result, req) => {
    if (req.method === 'GET') {
      return result.rows[0] || null;
    }
    return { success: true };
  }
});

export default handler;