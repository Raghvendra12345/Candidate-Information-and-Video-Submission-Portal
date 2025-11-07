const mongoose = require('mongoose');

const CandidateSchema = new mongoose.Schema({
  firstName: String,
  lastName: String,
  positionApplied: String,
  currentPosition: String,
  experienceYears: Number,
  resumeFileId: mongoose.Schema.Types.ObjectId, // GridFS file id
  resumeFilename: String,
  videoFileId: mongoose.Schema.Types.ObjectId,  // GridFS file id
  videoFilename: String,
  videoDuration: Number, // seconds
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Candidate', CandidateSchema);
