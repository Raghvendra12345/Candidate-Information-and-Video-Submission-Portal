const express = require('express');
const router = express.Router();
const multer = require('multer');
const mongoose = require('mongoose');
const Grid = require('gridfs-stream');
const Candidate = require('../models/Candidate');

const conn = mongoose.connection;
Grid.mongo = mongoose.mongo;
let gfs;
conn.once('open', () => {
  gfs = Grid(conn.db);
});

// multer memory storage so we can manually validate & pipe to GridFS
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // general cap 50MB for request
  fileFilter: (req, file, cb) => {
    if (file.fieldname === 'resume') {
      if (file.mimetype !== 'application/pdf') {
        return cb(new Error('Resume must be a PDF'));
      }
      // resume size will be checked via size in memory buffer
      return cb(null, true);
    } else if (file.fieldname === 'video') {
      // allow typical video MIME types
      const allowed = ['video/webm','video/mp4','video/x-matroska','video/ogg'];
      if (!allowed.includes(file.mimetype)) return cb(new Error('Unsupported video format'));
      return cb(null, true);
    }
    cb(null, false);
  }
}).fields([
  { name: 'resume', maxCount: 1 },
  { name: 'video', maxCount: 1 }
]);

// helper to write buffer to GridFS
function writeBufferToGridFS(buffer, filename, contentType) {
  return new Promise((resolve, reject) => {
    if (!gfs) return reject(new Error('GridFS not initialized'));
    const writeStream = gfs.createWriteStream({ filename, mode: 'w', content_type: contentType });
    writeStream.on('close', file => resolve(file));
    writeStream.on('error', err => reject(err));
    writeStream.write(buffer);
    writeStream.end();
  });
}

router.post('/submit', async (req, res) => {
  upload(req, res, async function (err) {
    try {
      if (err) {
        console.error('Multer error', err);
        return res.status(400).send(err.message || 'Upload error');
      }

      const {
        firstName, lastName, positionApplied, currentPosition, experienceYears, videoDuration
      } = req.body;

      // Basic validation
      if (!firstName || !lastName || !positionApplied || !currentPosition || experienceYears == null) {
        return res.status(400).send('Missing candidate fields');
      }

      // resume presence and checks
      const resumeFile = req.files?.resume?.[0];
      if (!resumeFile) return res.status(400).send('Resume is required.');
      if (resumeFile.mimetype !== 'application/pdf') return res.status(400).send('Resume must be a PDF.');
      if (resumeFile.size > 5 * 1024 * 1024) return res.status(400).send('Resume exceeds 5 MB.');

      // video checks
      const videoFile = req.files?.video?.[0];
      if (!videoFile) return res.status(400).send('Video is required.');
      // duration check from client: videoDuration param
      const dur = Number(videoDuration || 0);
      if (isNaN(dur) || dur <= 0) {
        // You may optionally compute duration server-side after saving / using ffprobe.
        return res.status(400).send('Invalid video duration provided.');
      }
      if (dur > 90) return res.status(400).send('Video exceeds maximum duration of 90 seconds.');

      // Save resume to GridFS
      const resumeSave = await writeBufferToGridFS(resumeFile.buffer, `resume_${Date.now()}_${resumeFile.originalname}`, resumeFile.mimetype);
      // Save video to GridFS
      const videoSave = await writeBufferToGridFS(videoFile.buffer, `video_${Date.now()}_${videoFile.originalname}`, videoFile.mimetype);

      // Create Candidate document
      const candidate = new Candidate({
        firstName, lastName, positionApplied, currentPosition,
        experienceYears: Number(experienceYears),
        resumeFileId: resumeSave._id,
        resumeFilename: resumeSave.filename,
        videoFileId: videoSave._id,
        videoFilename: videoSave.filename,
        videoDuration: dur
      });
      await candidate.save();

      return res.json({ success: true, id: candidate._id });
    } catch (error) {
      console.error('Submit error', error);
      return res.status(500).send(error.message || 'Server error');
    }
  });
});

// endpoint to download resume by candidate id
router.get('/:id/resume', async (req, res) => {
  try {
    const c = await Candidate.findById(req.params.id);
    if (!c) return res.status(404).send('Candidate not found');
    const fileId = c.resumeFileId;
    if (!fileId) return res.status(404).send('Resume not found');
    const readstream = gfs.createReadStream({ _id: fileId });
    res.setHeader('Content-Disposition', `attachment; filename="${c.resumeFilename}"`);
    readstream.pipe(res);
  } catch (err) {
    console.error(err);
    res.status(500).send('Error fetching resume');
  }
});

// endpoint to stream video by candidate id
router.get('/:id/video', async (req, res) => {
  try {
    const c = await Candidate.findById(req.params.id);
    if (!c) return res.status(404).send('Candidate not found');
    const fileId = c.videoFileId;
    if (!fileId) return res.status(404).send('Video not found');
    const readstream = gfs.createReadStream({ _id: fileId });
    res.setHeader('Content-Type', 'video/webm'); // may want to detect actual content_type
    readstream.pipe(res);
  } catch (err) {
    console.error(err);
    res.status(500).send('Error fetching video');
  }
});

module.exports = router;
