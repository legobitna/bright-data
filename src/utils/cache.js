const NodeCache = require('node-cache');

const TTL = parseInt(process.env.CACHE_TTL, 10) || 300;
const cache = new NodeCache({ stdTTL: TTL, checkperiod: 60 });

function buildKey(from, to, date, passengers) {
  return `${from}-${to}-${date}-${passengers}`;
}

function get(from, to, date, passengers) {
  const key = buildKey(from, to, date, passengers);
  return cache.get(key) || null;
}

function set(from, to, date, passengers, data) {
  const key = buildKey(from, to, date, passengers);
  cache.set(key, data);
}

module.exports = { get, set };
