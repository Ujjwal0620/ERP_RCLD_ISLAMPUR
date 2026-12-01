import mongoose,{Schema,type Model,type InferSchemaType} from "mongoose";
const schema=new Schema({
 code:{type:String,required:true,trim:true,uppercase:true,unique:true,index:true,maxlength:24},
 name:{type:String,required:true,trim:true,maxlength:180},
 category:{type:String,required:true,trim:true,maxlength:80},
 durationMonths:{type:Number,required:true,min:1,max:120},
 classesPerWeek:{type:Number,required:true,min:1,max:7},
 totalFeePaise:{type:Number,default:null,min:0,validate:{validator:(v:number|null)=>v===null||Number.isSafeInteger(v),message:"Fee must be integer paise"}},
 admissionFeePaise:{type:Number,default:0,min:0},
 registrationFeePaise:{type:Number,default:0,min:0},
 idCardFeePaise:{type:Number,default:0,min:0},
 labChargePaise:{type:Number,default:0,min:0},
 otherChargePaise:{type:Number,default:0,min:0},
 installmentCount:{type:Number,default:0,min:0,max:60},
 installmentAmountPaise:{type:Number,default:0,min:0},
 durationLabel:{type:String,default:"",trim:true},
 syllabus:{type:[Schema.Types.Mixed],default:[]},
 description:{type:String,default:""},
 requiredSkills:{type:[String],default:[]},aliases:{type:[String],default:[]},
 active:{type:Boolean,default:true,index:true},branchId:{type:String,default:"ISLAMPUR",required:true,index:true},
 createdBy:{type:Schema.Types.ObjectId,ref:"User"},updatedBy:{type:Schema.Types.ObjectId,ref:"User"}
},{timestamps:true,strict:"throw"});
export type CourseDocument=InferSchemaType<typeof schema>;
const Course=(mongoose.models.Course as Model<CourseDocument>)||mongoose.model<CourseDocument>("Course",schema);
export default Course;
