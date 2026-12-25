const { db, hydrateMaster, hydrateListing } = require('../catalogStore');

function configureLiveSockets(io, resolveAiShoppingAnswer) {
  const resumeTimers = new Map();

  io.on('connection', (socket) => {
    socket.on('live:join_room', ({ sessionId }) => {
      if (!sessionId) return;
      socket.join(`live_${sessionId}`);
    });

    socket.on('live:buyer_question', async (payload) => {
      const {
        sessionId,
        listingId,
        buyerName = 'Buyer',
        questionText = '',
      } = payload || {};
      if (!sessionId || !questionText.trim()) return;

      const qaResult = resolveAiShoppingAnswer
        ? await resolveAiShoppingAnswer(listingId, questionText)
        : {
            answerScript: `Thanks for asking: ${questionText}`,
            clipKey: 'overview',
            ttsLocale: 'hi-IN',
            langLabel: 'हिंदी',
            voiceArtist: 'Priya (Hinglish)',
          };

      const row = listingId
        ? db.prepare('SELECT * FROM seller_listings WHERE id = ?').get(listingId)
        : null;
      const master = row
        ? hydrateMaster(db.prepare('SELECT * FROM master_products WHERE id = ?').get(row.master_product_id))
        : null;
      const listing = row && master ? hydrateListing(row, db.prepare('SELECT * FROM master_products WHERE id = ?').get(row.master_product_id)) : null;

      const productClipUrl =
        (master && (master.productClips[qaResult.clipKey] || master.productClips.overview)) ||
        '';
      const avatarVideoUrl =
        qaResult.avatarVideoUrl || (listing && listing.sellerAvatar) || '';

      io.to(`live_${sessionId}`).emit('live:interrupt_qa', {
        triggeredBy: buyerName,
        questionText,
        answerScript: qaResult.answerScript,
        clipKey: qaResult.clipKey,
        ttsLocale: qaResult.ttsLocale,
        langLabel: qaResult.langLabel,
        voiceArtist: qaResult.voiceArtist,
        avatarVideoUrl,
        productClipUrl,
        interruptedAt: Date.now(),
      });

      // Auto-resume playlist loop after 15s (or earlier via live:qa_ended)
      if (resumeTimers.has(sessionId)) {
        clearTimeout(resumeTimers.get(sessionId));
      }
      const t = setTimeout(() => {
        io.to(`live_${sessionId}`).emit('live:resume_playlist', {
          resumeIndex: 0,
          resumeTimestampSec: 0,
        });
      }, 15000);
      resumeTimers.set(sessionId, t);
    });

    socket.on('live:qa_ended', ({ sessionId, nextIndex = 0, resumeTimestampSec = 0 }) => {
      if (!sessionId) return;
      if (resumeTimers.has(sessionId)) {
        clearTimeout(resumeTimers.get(sessionId));
        resumeTimers.delete(sessionId);
      }
      io.to(`live_${sessionId}`).emit('live:resume_playlist', {
        currentIndex: nextIndex,
        currentTimestampSec: resumeTimestampSec,
      });
    });
  });
}

module.exports = { configureLiveSockets };
