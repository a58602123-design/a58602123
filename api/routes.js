'use strict';
const {listRoutes} = require('../lib/routes');
const {send} = require('../lib/http');
module.exports = (req, res) => send(res, 200, listRoutes(), 3600);
