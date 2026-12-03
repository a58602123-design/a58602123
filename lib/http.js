'use strict';
function send(res, status, body, cdnSeconds) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const cc = status === 200 && cdnSeconds ? `public, s-maxage=${cdnSeconds}, stale-while-revalidate=${cdnSeconds}` : 'no-store';
  res.setHeader('Cache-Control', cc);
  res.setHeader('CDN-Cache-Control', cc);
  return res.end(JSON.stringify(body));
}
module.exports = {send};
