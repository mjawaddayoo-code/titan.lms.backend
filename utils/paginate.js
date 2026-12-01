// Shared "20 per page by default" pagination for the hand-written list
// controllers (Student/Teacher/Parent/Staff) that can't use crudFactory
// because they need extra scoping/stats logic. Mirrors exactly what
// crudFactory.getAll already does for Class/Subject: pagination only
// kicks in when the caller explicitly asks for it via ?page= or ?limit=
// (defaulting limit to 20 once asked) - many other places in this app
// (Voucher/Result/Exam form dropdowns, ID card generation, search-by-code)
// call these same list endpoints expecting the FULL roster with no limit,
// so an always-on default would silently truncate them. The big table
// pages (Students/Teachers/Parents/Staff) are the ones updated to pass
// page/limit and render Previous/Next + page numbers from the response.
const paginate = (req) => {
  const requestedPagination = req.query.page !== undefined || req.query.limit !== undefined;
  if (!requestedPagination) return { page: 1, limit: 0, skip: 0 };

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.max(1, parseInt(req.query.limit, 10) || 20);
  return { page, limit, skip: (page - 1) * limit };
};

module.exports = { paginate };
