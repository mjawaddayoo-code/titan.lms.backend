/**
 * Adds Pakistani demo courses, batches and student accounts without deleting existing data.
 * Demo-only accounts use reserved .example email addresses and shared demo password.
 * Run: npm run seed:pakistan
 */
require('dotenv').config();
if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED_IN_PRODUCTION !== 'true') {
  console.error('Refusing to seed demo data in production.'); process.exit(1);
}
const mongoose = require('mongoose');
const connectDB = require('../config/db');
const Class = require('../models/Class');
const Course = require('../models/Course');
const Student = require('../models/Student');
const User = require('../models/User');
const { signQrToken } = require('./generateQR');

const courses = [
  { key:'WD', title:'Web Development', description:'HTML, CSS, JavaScript, responsive design, React basics and portfolio projects.', durationLabel:'4 months', lessons:48, grade:'WD', section:'B2', batch:'Web Development - Evening Batch', days:['Monday','Wednesday','Friday'], startTime:'16:00', endTime:'18:00', city:'Sukkur', campus:'Sukkur Campus', room:'Computer Lab 1', fee:1000 },
  { key:'ENG', title:'English Language & Spoken English', description:'Speaking, listening, grammar, vocabulary, interview and workplace communication.', durationLabel:'3 months', lessons:36, grade:'ENG', section:'B1', batch:'English Language - Morning Batch', days:['Monday','Tuesday','Thursday'], startTime:'10:00', endTime:'12:00', city:'Sukkur', campus:'Sukkur Campus', room:'Room 2', fee:1000 },
  { key:'GD', title:'Graphic Design', description:'Design fundamentals, typography, branding, social media creatives and portfolio work.', durationLabel:'3 months', lessons:36, grade:'GD', section:'B1', batch:'Graphic Design - Afternoon Batch', days:['Tuesday','Thursday','Saturday'], startTime:'13:00', endTime:'15:00', city:'Sukkur', campus:'Sukkur Campus', room:'Design Lab', fee:1000 },
  { key:'OFF', title:'MS Office & Computer Basics', description:'Computer fundamentals, Word, Excel, PowerPoint, email and safe internet use.', durationLabel:'2 months', lessons:24, grade:'OFF', section:'B1', batch:'MS Office - Morning Batch', days:['Monday','Wednesday','Friday'], startTime:'08:30', endTime:'10:00', city:'Sukkur', campus:'Sukkur Campus', room:'Computer Lab 2', fee:1000 },
  { key:'PY', title:'Python Programming', description:'Python basics, problem solving, functions, files and beginner automation projects.', durationLabel:'3 months', lessons:36, grade:'PY', section:'B1', batch:'Python Programming - Evening Batch', days:['Tuesday','Thursday','Saturday'], startTime:'17:00', endTime:'19:00', city:'Sukkur', campus:'Sukkur Campus', room:'Computer Lab 1', fee:1000 },
  { key:'FREE', title:'Freelancing & Digital Skills', description:'Freelancing profiles, client communication, proposals, portfolios and digital work basics.', durationLabel:'6 weeks', lessons:18, grade:'FREE', section:'B1', batch:'Freelancing - Weekend Batch', days:['Saturday','Sunday'], startTime:'11:00', endTime:'13:00', city:'Sukkur', campus:'Sukkur Campus', room:'Room 3', fee:1000 },
];
const students = [
  ['STU-PAK-001','Muhammad Ahmed','WD','ahmed'], ['STU-PAK-002','Ayesha Khan','ENG','ayesha'],
  ['STU-PAK-003','Abdul Rehman','GD','rehman'], ['STU-PAK-004','Fatima Ali','OFF','fatima'],
  ['STU-PAK-005','Hassan Raza','PY','hassan'], ['STU-PAK-006','Zainab Iqbal','FREE','zainab'],
  ['STU-PAK-007','Bilal Hussain','WD','bilal'], ['STU-PAK-008','Sanaullah Memon','ENG','sanaullah'],
  ['STU-PAK-009','Maryam Shaikh','GD','maryam'], ['STU-PAK-010','Usman Jatoi','OFF','usman'],
  ['STU-PAK-011','Hira Chandio','PY','hira'], ['STU-PAK-012','Danish Brohi','FREE','danish'],
];
// Expand the starter roster into a large development dataset (10 students per course).
const namePool = ['Muhammad Ahmed','Ayesha Khan','Abdul Rehman','Fatima Ali','Hassan Raza','Zainab Iqbal','Bilal Hussain','Sanaullah Memon','Maryam Shaikh','Usman Jatoi','Hira Chandio','Danish Brohi','Ali Raza','Iqra Malik','Hamza Qureshi','Noor Fatima','Saad Ahmed','Laiba Shah','Umar Farooq','Mahnoor Siddiqui'];
const baseStudents = students.slice();
for (let i = 0; i < 108; i++) {
 const key = courses[i % courses.length].key;
 const name = namePool[i % namePool.length];
 const handle = `student${String(i+13).padStart(3,'0')}`;
 students.push([`STU-PAK-${String(i+13).padStart(3,'0')}`, `${name} ${Math.floor(i/namePool.length)+1}`, key, handle]);
}

async function run(){
 await connectDB();
 try {
  const batchByKey = {}, courseByKey = {};
  for(const c of courses){
   const batch = await Class.findOneAndUpdate({grade:c.grade,section:c.section},{$set:{name:c.batch,grade:c.grade,section:c.section,days:c.days,startTime:c.startTime,endTime:c.endTime,durationLabel:c.durationLabel,campus:c.campus,city:c.city,room:c.room,capacity:25,isActive:true,enrollmentOpen:true}}, {upsert:true,new:true,setDefaultsOnInsert:true,runValidators:true});
   batchByKey[c.key]=batch;
   courseByKey[c.key]=await Course.findOneAndUpdate({title:c.title},{$set:{title:c.title,description:c.description,durationLabel:c.durationLabel,lessons:c.lessons,classes:[batch._id],isActive:true,enrollmentOpen:true}}, {upsert:true,new:true,setDefaultsOnInsert:true,runValidators:true});
  }
  for(let i=0;i<students.length;i++){
   const [legacyStudentId,name,key,handle]=students[i], studentId=String(i+1).padStart(6,'0'), email=`${handle}.demo@titan.example`, batch=batchByKey[key], course=courseByKey[key];
   let s=await Student.findOne({studentId});
   if(!s) s=new Student({studentId});
   Object.assign(s,{name,email,class:batch._id,course:course._id,section:batch.section,roll:i+1,phone:`+92 300 555${String(i+1).padStart(4,'0')}`,guardian:['Muhammad Aslam','Shazia Bibi','Imran Ahmed','Nadia Parveen'][i%4],address:'Sukkur, Sindh, Pakistan',gender:i%2?'Female':'Male',admissionDate:s.admissionDate||new Date(),session:String(new Date().getFullYear()),fee:1000,status:'Active'});
   if(!s.qrToken) s.qrToken=signQrToken('student',s._id.toString());
   await s.save();
   let u=await User.findOne({email}); if(!u)u=new User({email});
   u.name=name;u.role='student';u.student=s._id;u.status='Active';u.password='Student@12345';await u.save();
  }
  console.log(`Seeded/updated ${courses.length} Pakistani course catalog entries, batches, and ${students.length} demo students. No collections were wiped.`);
  console.log('Demo student password: Student@12345 (development/demo only). Total demo students configured: 120.');
 } finally { await mongoose.disconnect(); }
}
run().catch(async e=>{console.error('Seed failed:',e.message);await mongoose.disconnect().catch(()=>{});process.exit(1);});
