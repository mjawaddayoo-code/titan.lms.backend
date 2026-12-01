const asyncHandler = require('express-async-handler');

/**
 * Builds standard getAll/getOne/create/update/remove handlers for a
 * straightforward Mongoose model so each controller file only has to
 * define the behavior that's actually special about that resource
 * (class-scoping, teacher authorization, status transitions, etc).
 *
 * options.populate  - string or array passed to .populate()
 * options.searchable - field names eligible for a `?search=` text match
 * options.filterable - field names allowed to be used as exact-match query filters
 */
const crudFactory = (Model, options = {}) => {
  const { populate, searchable = [], filterable = [] } = options;

  const applyPopulate = (query) => (populate ? query.populate(populate) : query);

  const getAll = asyncHandler(async (req, res) => {
    const filter = {};

    filterable.forEach((field) => {
      if (req.query[field]) filter[field] = req.query[field];
    });

    if (req.query.search && searchable.length) {
      filter.$or = searchable.map((field) => ({
        [field]: { $regex: req.query.search, $options: 'i' },
      }));
    }

    const page = parseInt(req.query.page, 10) || 1;
    // 20 per page once pagination is requested via ?page= or ?limit=;
    // omit both entirely and every item is returned (dropdown/search
    // callers elsewhere in the app rely on this - only the big table
    // pages pass page/limit).
    const requestedPagination = req.query.page !== undefined || req.query.limit !== undefined;
    const limit = requestedPagination ? Math.max(1, parseInt(req.query.limit, 10) || 20) : 0;
    const query = applyPopulate(Model.find(filter)).sort({ createdAt: -1 });

    if (limit) query.skip((page - 1) * limit).limit(limit);

    const [items, total] = await Promise.all([query, Model.countDocuments(filter)]);

    res.json({ success: true, count: items.length, total, page, items });
  });

  const getOne = asyncHandler(async (req, res) => {
    const item = await applyPopulate(Model.findById(req.params.id));
    if (!item) {
      res.status(404);
      throw new Error(`${Model.modelName} not found`);
    }
    res.json({ success: true, item });
  });

  const create = asyncHandler(async (req, res) => {
    const item = await Model.create(req.body);
    res.status(201).json({ success: true, item });
  });

  const update = asyncHandler(async (req, res) => {
    const item = await Model.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });
    if (!item) {
      res.status(404);
      throw new Error(`${Model.modelName} not found`);
    }
    res.json({ success: true, item });
  });

  const remove = asyncHandler(async (req, res) => {
    const item = await Model.findByIdAndDelete(req.params.id);
    if (!item) {
      res.status(404);
      throw new Error(`${Model.modelName} not found`);
    }
    res.json({ success: true, message: `${Model.modelName} deleted` });
  });

  return { getAll, getOne, create, update, remove };
};

module.exports = crudFactory;
