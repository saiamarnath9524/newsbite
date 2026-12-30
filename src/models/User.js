const mongoose = require('mongoose');
const userschema = new mongoose.Schema({
  username:{
    type:String,
    required:true,
    unique:true
  },
  password:{
    type:String,
    required:true
  },

  favorites:[
    {
      title:String,
      description:String,
      url:String,
      image:String,
      source:String,
      publishedAt:String
    }
  ]
});

module.exports = mongoose.model('User',userschema);