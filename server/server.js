require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bodyParser = require('body-parser');
const candidateRoutes = require('./routes/candidates');

const app = express();
app.use(cors());
app.use(bodyParser.json());

// connect to mongodb
const mongoURI = process.env.MONGO_URI || 'mongodb://localhost:27017/candidate_db';
mongoose.connect(mongoURI, { useNewUrlParser: true, useUnifiedTopology: true })
  .then(() => console.log('MongoDB connected'))
  .catch(err => {
    console.error('Mongo connection error', err);
    process.exit(1);
  });

app.use('/api/candidates', candidateRoutes);

// static serve for uploaded items if needed
app.use('/uploads', express.static('uploads'));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log('Server listening on', PORT));
