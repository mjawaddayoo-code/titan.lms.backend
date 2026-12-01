const Subject = require('../models/Subject');
const crudFactory = require('../utils/crudFactory');

const base = crudFactory(Subject, {
  populate: [{ path: 'teacher' }, { path: 'classes' }],
  searchable: ['name', 'code'],
  filterable: ['teacher'],
});

module.exports = base;
