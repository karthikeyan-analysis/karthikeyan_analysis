"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.setStudentPortalCredentials = exports.rejectEnrollmentApplication = exports.approveEnrollmentApplication = exports.submitEnrollmentApplication = exports.checkUsernameAvailable = exports.validateEnrollmentLink = exports.createEnrollmentInvite = void 0;
const crypto = __importStar(require("crypto"));
const admin = __importStar(require("firebase-admin"));
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
const coHostAccounts_1 = require("../liveClasses/coHostAccounts");
const passwordHash_1 = require("../auth/passwordHash");
const INVITE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const BALANCE_FEE_DAYS = 28;
const WORK_STATUSES = [
    "Government Employee",
    "Private Employee",
    "Homemaker",
    "Full Time Aspirant",
];
const REQUIRED_TERM_KEYS = [
    "term1",
    "term2",
    "term3",
    "term4",
    "term5",
    "term6",
];
function str(val) {
    return typeof val === "string" ? val.trim() : "";
}
function isValidIsoDate(val) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(val))
        return false;
    const [y, m, d] = val.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (dt.getUTCFullYear() === y &&
        dt.getUTCMonth() === m - 1 &&
        dt.getUTCDate() === d);
}
function computeBalanceDueDate(dateOfAdmission, feeStatus) {
    if (feeStatus !== "half" || !isValidIsoDate(dateOfAdmission))
        return "";
    const [y, m, d] = dateOfAdmission.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + BALANCE_FEE_DAYS))
        .toISOString()
        .slice(0, 10);
}
function validateYear(year, label, required, errors) {
    if (!year) {
        if (required)
            errors.push(`${label} is required.`);
        return;
    }
    if (!/^\d{4}$/.test(year)) {
        errors.push(`${label} must be a 4-digit year (YYYY).`);
    }
}
function validatePercentage(pct, label, required, errors) {
    if (!pct) {
        if (required)
            errors.push(`${label} is required.`);
        return;
    }
    const n = Number(pct);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
        errors.push(`${label} must be between 0 and 100.`);
    }
}
function generateReadablePassword() {
    const num = crypto.randomInt(1000, 10000);
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    const c1 = chars[crypto.randomInt(0, chars.length)];
    const c2 = chars[crypto.randomInt(0, chars.length)];
    return `Pass@${num}${c1}${c2}`;
}
function generateCandidateUsername(year, attempt) {
    const rand = crypto.randomInt(1000, 10000);
    const extra = attempt > 2 ? crypto.randomBytes(2).toString("hex") : "";
    return `ka-${year}-${rand}${extra}`.toLowerCase();
}
/**
 * Admin creates a per-student one-time enrollment invite URL expiring in 10 minutes.
 */
exports.createEnrollmentInvite = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError("unauthenticated", "Login required.");
    }
    await (0, coHostAccounts_1.assertFullAdmin)(request.auth.uid);
    const batchId = str(request.data?.batchId);
    const scheduledFormId = str(request.data?.scheduledFormId);
    const label = str(request.data?.label);
    if (!batchId) {
        throw new https_1.HttpsError("invalid-argument", "Target batch is required.");
    }
    const db = admin.firestore();
    const batchSnap = await db.collection("batches").doc(batchId).get();
    if (!batchSnap.exists) {
        throw new https_1.HttpsError("not-found", "Target batch not found.");
    }
    const token = crypto.randomBytes(24).toString("base64url");
    const nowMs = Date.now();
    const expiresAtMs = nowMs + INVITE_TTL_MS;
    await db.collection("shareableFormLinks").doc(token).set({
        token,
        formId: "",
        batchId,
        batchName: str(batchSnap.data()?.name),
        scheduledFormId: scheduledFormId || "",
        label,
        oneTime: true,
        used: false,
        usedByFormId: "",
        status: "active",
        clickCount: 0,
        createdBy: request.auth.uid,
        createdAtMs: nowMs,
        createdAt: firestore_1.FieldValue.serverTimestamp(),
        expiresAtMs,
        expiresAt: firestore_1.Timestamp.fromMillis(expiresAtMs),
    });
    return {
        token,
        batchId,
        expiresAtMs,
        ttlMinutes: 10,
    };
});
/**
 * Validates whether a shareable/per-student enrollment link is still usable.
 */
exports.validateEnrollmentLink = (0, https_1.onCall)({ cors: true, invoker: "public" }, async (request) => {
    const token = str(request.data?.token);
    if (!token) {
        return { valid: false, reason: "not_found", message: "No enrollment token provided." };
    }
    const db = admin.firestore();
    let docSnap = await db.collection("shareableFormLinks").doc(token).get();
    if (!docSnap.exists) {
        const qSnap = await db
            .collection("shareableFormLinks")
            .where("token", "==", token)
            .limit(1)
            .get();
        if (qSnap.empty) {
            return {
                valid: false,
                reason: "not_found",
                message: "This application link is invalid or was not found.",
            };
        }
        docSnap = qSnap.docs[0];
    }
    const data = docSnap.data() || {};
    if (data.status === "revoked") {
        return {
            valid: false,
            reason: "revoked",
            message: "This application link has been revoked by the administrator.",
        };
    }
    if (data.used === true || data.status === "used") {
        return {
            valid: false,
            reason: "used",
            message: "This application link has already been used. Applications can only be submitted once.",
        };
    }
    const expiresAtMs = typeof data.expiresAtMs === "number"
        ? data.expiresAtMs
        : data.expiresAt?.toMillis?.() ?? 0;
    if (expiresAtMs > 0 && Date.now() > expiresAtMs) {
        return {
            valid: false,
            reason: "expired",
            message: "This application link has expired (valid for 10 minutes from creation). Please request a new link from the administrator.",
        };
    }
    return {
        valid: true,
        batchId: str(data.batchId),
        scheduledFormId: str(data.scheduledFormId),
        oneTime: data.oneTime === true,
        expiresAtMs: expiresAtMs || null,
    };
});
/**
 * Checks if a preferred username is available (no collision in usernames/students/enrollmentForms).
 */
exports.checkUsernameAvailable = (0, https_1.onCall)({ cors: true, invoker: "public" }, async (request) => {
    const username = str(request.data?.username).toLowerCase();
    if (!username)
        return { available: false, reason: "Username is required." };
    const db = admin.firestore();
    const [reserved, students, forms] = await Promise.all([
        db.collection("usernames").doc(username).get(),
        db.collection("students").where("portalUsername", "==", username).limit(1).get(),
        db.collection("enrollmentForms").where("portalUsername", "==", username).limit(1).get(),
    ]);
    const available = !reserved.exists && students.empty && forms.empty;
    return {
        available,
        reason: available ? "" : "This username is already taken.",
    };
});
/**
 * Server-side enrollment submission:
 * - Validates every required PDF field & format
 * - Atomically enforces 10-minute invite expiry & one-time submission
 * - Atomically guarantees unique username & auto-generated Student ID
 * - Stores securely hashed password (scrypt); never stores plaintext password
 */
exports.submitEnrollmentApplication = (0, https_1.onCall)({ cors: true, invoker: "public" }, async (request) => {
    const payload = request.data || {};
    const inviteToken = str(payload.inviteToken);
    const preferredUsername = str(payload.preferredUsername).toLowerCase();
    const p = payload.personalDetails || {};
    const a = payload.addressDetails || {};
    const ed = payload.educationalDetails || {};
    const d = payload.demographicDetails || {};
    const b = payload.batchDetails || {};
    const t = payload.termsAndConditions || {};
    const studentName = str(p.studentName || p.candidateName);
    const fatherName = str(p.fatherName);
    const dateOfBirth = str(d.dateOfBirth || p.dateOfBirth);
    const gender = str(p.gender) || "Male";
    const mobileNo = str(p.mobileNo);
    const whatsappNo = str(p.whatsappNo);
    const email = str(p.email).toLowerCase();
    const photoURL = str(p.photoURL);
    const doorNo = str(a.doorNo);
    const streetName = str(a.streetName || a.streetNagar);
    const city = str(a.city || a.taluk);
    const district = str(a.district);
    const pincode = str(a.pincode);
    // Educational qualifications (new 4-block structure)
    const quals = ed.qualifications || {};
    const ugDegree = str(quals.ug?.degree);
    const ugPassingYear = str(quals.ug?.passingYear);
    const ugPercentage = str(quals.ug?.percentage);
    const pgDegree = str(quals.pg?.degree);
    const pgPassingYear = str(quals.pg?.passingYear);
    const pgPercentage = str(quals.pg?.percentage);
    const bedDegree = str(quals.bEd?.degree);
    const bedPassingYear = str(quals.bEd?.passingYear);
    const bedPercentage = str(quals.bEd?.percentage);
    const mphilDegree = str(quals.mPhilPhd?.degree);
    const mphilPassingYear = str(quals.mPhilPhd?.passingYear);
    const mphilPercentage = str(quals.mPhilPhd?.percentage);
    const workStatus = str(d.workStatus);
    const postName = str(d.postName);
    const departmentName = str(d.departmentName);
    const formerStudent = str(b.formerStudent);
    const batchId = str(payload.batchId);
    const dateOfAdmission = str(b.dateOfAdmission);
    const feeStatus = str(b.feeStatus); // optional: "", "full", "half"
    const dateOfPayment = str(b.dateOfPayment);
    const modeOfTransaction = str(b.modeOfTransaction);
    const transactionId = str(b.transactionId);
    const errors = [];
    // 01 Personal Information
    if (!studentName)
        errors.push("Student Name is required.");
    if (!fatherName)
        errors.push("Father's Name is required.");
    if (!mobileNo)
        errors.push("Mobile Number is required.");
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errors.push("A valid Email Address is required.");
    }
    if (!doorNo)
        errors.push("Door No. is required.");
    if (!streetName)
        errors.push("Street Name is required.");
    if (!city)
        errors.push("City is required.");
    if (!district)
        errors.push("District is required.");
    if (!/^\d{6}$/.test(pincode)) {
        errors.push("PIN Code must be exactly 6 digits.");
    }
    // 02 Educational Information
    if (!ugDegree)
        errors.push("UG Degree is required.");
    validateYear(ugPassingYear, "UG Passing Year", true, errors);
    validatePercentage(ugPercentage, "UG Percentage of Marks", true, errors);
    validateYear(pgPassingYear, "PG Passing Year", false, errors);
    validatePercentage(pgPercentage, "PG Percentage of Marks", false, errors);
    validateYear(bedPassingYear, "B.Ed Passing Year", false, errors);
    validatePercentage(bedPercentage, "B.Ed Percentage of Marks", false, errors);
    validateYear(mphilPassingYear, "M.Phil / Ph.D Passing Year", false, errors);
    validatePercentage(mphilPercentage, "M.Phil / Ph.D Percentage of Marks", false, errors);
    // Employment / Work Status
    if (!WORK_STATUSES.includes(workStatus)) {
        errors.push("Current Work Status is required.");
    }
    if (workStatus === "Government Employee") {
        if (!postName)
            errors.push("Post Name is required for Government Employees.");
        if (!departmentName)
            errors.push("Department is required for Government Employees.");
    }
    // 03 Course & Batch Selection
    if (formerStudent !== "yes" && formerStudent !== "no") {
        errors.push("Please answer whether you are a former student.");
    }
    if (!batchId)
        errors.push("Select Batch is required.");
    if (!dateOfAdmission || !isValidIsoDate(dateOfAdmission)) {
        errors.push("Date of Admission is required.");
    }
    if (feeStatus && feeStatus !== "full" && feeStatus !== "half") {
        errors.push("Invalid Fee Payment Status.");
    }
    // 06 Declaration & Confirmation
    for (const k of REQUIRED_TERM_KEYS) {
        if (t[k] !== true) {
            errors.push(`Please accept term ${k.replace("term", "")}.`);
        }
    }
    if (t.agreedAllTerms !== true) {
        errors.push("Please accept the final Declaration & Terms and Conditions checkbox.");
    }
    if (errors.length > 0) {
        throw new https_1.HttpsError("invalid-argument", errors.join(" "));
    }
    const db = admin.firestore();
    const balanceDueDate = computeBalanceDueDate(dateOfAdmission, feeStatus);
    // Build records array for legacy admin/PDF/Excel compatibility
    const eduRecords = [
        {
            tier: "UG",
            degree: ugDegree,
            major: "",
            percentage: ugPercentage,
            percentageOfMarks: ugPercentage,
            passingYear: ugPassingYear,
            yearOfPassing: ugPassingYear,
            pstm: "No",
        },
    ];
    if (pgDegree || pgPassingYear || pgPercentage) {
        eduRecords.push({
            tier: "PG",
            degree: pgDegree,
            major: "",
            percentage: pgPercentage,
            percentageOfMarks: pgPercentage,
            passingYear: pgPassingYear,
            yearOfPassing: pgPassingYear,
            pstm: "No",
        });
    }
    if (bedDegree || bedPassingYear || bedPercentage) {
        eduRecords.push({
            tier: "B.Ed",
            degree: bedDegree,
            major: "",
            percentage: bedPercentage,
            percentageOfMarks: bedPercentage,
            passingYear: bedPassingYear,
            yearOfPassing: bedPassingYear,
            pstm: "No",
        });
    }
    if (mphilDegree || mphilPassingYear || mphilPercentage) {
        eduRecords.push({
            tier: "M.Phil / Ph.D",
            degree: mphilDegree,
            major: "",
            percentage: mphilPercentage,
            percentageOfMarks: mphilPercentage,
            passingYear: mphilPassingYear,
            yearOfPassing: mphilPassingYear,
            pstm: "No",
        });
    }
    const batchSnap = await db.collection("batches").doc(batchId).get();
    if (!batchSnap.exists) {
        throw new https_1.HttpsError("not-found", "Selected batch was not found.");
    }
    const batchName = str(batchSnap.data()?.name) || str(payload.batchName);
    const year = new Date().getFullYear();
    const formRef = db.collection("enrollmentForms").doc();
    const password = generateReadablePassword();
    const passwordHash = (0, passwordHash_1.hashPassword)(password);
    // Pre-check preferredUsername against existing students/enrollmentForms outside tx too
    if (preferredUsername) {
        const [existingStudents, existingForms] = await Promise.all([
            db.collection("students").where("portalUsername", "==", preferredUsername).limit(1).get(),
            db.collection("enrollmentForms").where("portalUsername", "==", preferredUsername).limit(1).get(),
        ]);
        if (!existingStudents.empty || !existingForms.empty) {
            throw new https_1.HttpsError("already-exists", "This username is already taken.");
        }
    }
    const result = await db.runTransaction(async (tx) => {
        // 1. Validate & reserve invite token (if provided)
        let linkRef = null;
        if (inviteToken) {
            linkRef = db.collection("shareableFormLinks").doc(inviteToken);
            const linkSnap = await tx.get(linkRef);
            if (!linkSnap.exists) {
                throw new https_1.HttpsError("not-found", "This application link is invalid or was not found.");
            }
            const linkData = linkSnap.data() || {};
            if (linkData.status === "revoked") {
                throw new https_1.HttpsError("permission-denied", "This application link has been revoked.");
            }
            if (linkData.used === true || linkData.status === "used") {
                throw new https_1.HttpsError("already-exists", "This application link has already been used. Applications can only be submitted once.");
            }
            const expiresAtMs = typeof linkData.expiresAtMs === "number"
                ? linkData.expiresAtMs
                : linkData.expiresAt?.toMillis?.() ?? 0;
            if (expiresAtMs > 0 && Date.now() > expiresAtMs) {
                throw new https_1.HttpsError("deadline-exceeded", "This application link has expired (10-minute limit). Please request a new link.");
            }
        }
        // 2. Allocate unique Student ID atomically
        const counterRef = db.collection("admissionMeta").doc("enrollmentCounter");
        const counterSnap = await tx.get(counterRef);
        const nextCount = counterSnap.exists
            ? Number(counterSnap.data()?.count || 0) + 1
            : 1;
        const studentId = `STU-${year}-${String(nextCount).padStart(4, "0")}`;
        // 3. Allocate unique username atomically via usernames/{username}
        let username = "";
        if (preferredUsername) {
            const uRef = db.collection("usernames").doc(preferredUsername);
            const uSnap = await tx.get(uRef);
            if (uSnap.exists) {
                throw new https_1.HttpsError("already-exists", "This username is already taken.");
            }
            username = preferredUsername;
        }
        else {
            for (let attempt = 0; attempt < 10; attempt++) {
                const candidate = generateCandidateUsername(year, attempt);
                const uRef = db.collection("usernames").doc(candidate);
                const uSnap = await tx.get(uRef);
                if (!uSnap.exists) {
                    username = candidate;
                    break;
                }
            }
            if (!username) {
                username = `ka-${year}-${formRef.id.slice(0, 6).toLowerCase()}`;
            }
        }
        const now = firestore_1.FieldValue.serverTimestamp();
        const nowIso = new Date().toISOString();
        tx.set(counterRef, { count: nextCount, updatedAt: now }, { merge: true });
        tx.set(db.collection("usernames").doc(username), {
            username,
            formId: formRef.id,
            studentId,
            createdAt: now,
        });
        const docData = {
            batchId,
            batchName,
            courseName: str(payload.courseName) || batchName,
            scheduledFormId: str(payload.scheduledFormId),
            scheduledFormTitle: str(payload.scheduledFormTitle),
            status: "submitted",
            approvalStatus: "pending",
            submittedBy: email,
            submittedAt: now,
            submittedAtIso: nowIso,
            portalUsername: username,
            portalPasswordHash: passwordHash,
            // Never write plaintext portalPassword
            studentId,
            inviteToken: inviteToken || "",
            formVersion: "pdf-v2",
            personalDetails: {
                studentName,
                candidateName: studentName,
                initials: str(p.initials),
                fatherName,
                gender,
                email,
                mobileNo,
                whatsappNo,
                photoURL,
            },
            addressDetails: {
                doorNo,
                streetName,
                streetNagar: streetName,
                city,
                taluk: str(a.taluk) || city,
                district,
                pincode,
                state: str(a.state) || "Tamil Nadu",
            },
            educationalDetails: {
                qualifications: {
                    ug: {
                        degree: ugDegree,
                        passingYear: ugPassingYear,
                        percentage: ugPercentage,
                    },
                    pg: {
                        degree: pgDegree,
                        passingYear: pgPassingYear,
                        percentage: pgPercentage,
                    },
                    bEd: {
                        degree: bedDegree,
                        passingYear: bedPassingYear,
                        percentage: bedPercentage,
                    },
                    mPhilPhd: {
                        degree: mphilDegree,
                        passingYear: mphilPassingYear,
                        percentage: mphilPercentage,
                    },
                },
                records: eduRecords,
            },
            demographicDetails: {
                dateOfBirth,
                maritalStatus: str(d.maritalStatus),
                workStatus,
                postName: workStatus === "Government Employee" ? postName : "",
                departmentName: workStatus === "Government Employee" ? departmentName : "",
                previousTnpscExperience: str(d.previousTnpscExperience),
            },
            otherDetails: {
                dateOfBirth,
                maritalStatus: str(d.maritalStatus),
                workStatus,
                postName: workStatus === "Government Employee" ? postName : "",
                departmentName: workStatus === "Government Employee" ? departmentName : "",
                previousTnpscExperience: str(d.previousTnpscExperience),
            },
            batchDetails: {
                batchName,
                courseName: str(payload.courseName) || batchName,
                formerStudent,
                dateOfAdmission,
                feeStatus,
                balanceDueDate,
                dateOfPayment,
                modeOfTransaction,
                transactionId,
            },
            termsAndConditions: {
                term1: true,
                term2: true,
                term3: true,
                term4: true,
                term5: true,
                term6: true,
                agreedAllTerms: true,
            },
            declarationTerms: Array.isArray(payload.declarationTerms)
                ? payload.declarationTerms.map((x) => str(x)).filter(Boolean)
                : [],
            declarationText: str(payload.declarationText),
            createdAt: now,
            updatedAt: now,
        };
        tx.set(formRef, docData);
        if (linkRef) {
            tx.update(linkRef, {
                used: true,
                status: "used",
                usedAt: now,
                usedByFormId: formRef.id,
                clickCount: firestore_1.FieldValue.increment(1),
                lastClickedAt: now,
            });
        }
        return {
            formId: formRef.id,
            username,
            studentId,
            balanceDueDate,
            submittedAtIso: nowIso,
        };
    });
    return {
        ...result,
        password, // Returned ONCE on submission so student can save it
    };
});
/**
 * Admin approves an enrollment application and creates/activates the student record
 * with hashed password and admission details populated for the dashboard.
 */
exports.approveEnrollmentApplication = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError("unauthenticated", "Login required.");
    }
    await (0, coHostAccounts_1.assertFullAdmin)(request.auth.uid);
    const formId = str(request.data?.formId);
    if (!formId) {
        throw new https_1.HttpsError("invalid-argument", "formId is required.");
    }
    const db = admin.firestore();
    const formRef = db.collection("enrollmentForms").doc(formId);
    const formSnap = await formRef.get();
    if (!formSnap.exists) {
        throw new https_1.HttpsError("not-found", "Enrollment application not found.");
    }
    const form = formSnap.data() || {};
    const p = form.personalDetails || {};
    const a = form.addressDetails || {};
    const d = form.demographicDetails || form.otherDetails || {};
    const b = form.batchDetails || {};
    const ed = form.educationalDetails || {};
    const email = str(p.email || form.submittedBy).toLowerCase();
    if (!email) {
        throw new https_1.HttpsError("failed-precondition", "Applicant email is missing.");
    }
    const studentName = str(p.studentName || p.candidateName) || "Student";
    const studentId = str(form.studentId || form.portalUsername);
    const portalUsername = str(form.portalUsername).toLowerCase();
    const portalPasswordHash = str(form.portalPasswordHash) ||
        (form.portalPassword ? (0, passwordHash_1.hashPassword)(String(form.portalPassword)) : "");
    const targetBatchId = str(form.batchId);
    const nowIso = new Date().toISOString();
    const adminEmail = str(request.auth.token?.email) || request.auth.uid;
    const studentSnap = await db
        .collection("students")
        .where("email", "==", email)
        .limit(1)
        .get();
    const admissionProfile = {
        enrollmentFormId: formId,
        fatherName: str(p.fatherName),
        dob: str(d.dateOfBirth || p.dateOfBirth),
        gender: str(p.gender),
        mobileNo: str(p.mobileNo),
        whatsappNo: str(p.whatsappNo),
        address: {
            doorNo: str(a.doorNo),
            streetName: str(a.streetName || a.streetNagar),
            city: str(a.city || a.taluk),
            district: str(a.district),
            pincode: str(a.pincode),
        },
        workStatus: str(d.workStatus),
        postName: str(d.postName),
        departmentName: str(d.departmentName),
        formerStudent: str(b.formerStudent),
        feeStatus: str(b.feeStatus),
        balanceDueDate: str(b.balanceDueDate),
        course: str(form.courseName || b.courseName || form.batchName),
        enrolledDate: str(b.dateOfAdmission) || nowIso.slice(0, 10),
        qualifications: ed.qualifications || null,
        educationRecords: Array.isArray(ed.records) ? ed.records : [],
    };
    let studentDocId = "";
    const batch = db.batch();
    if (!studentSnap.empty) {
        const existingDoc = studentSnap.docs[0];
        studentDocId = existingDoc.id;
        const existingData = existingDoc.data() || {};
        const currentBatchIds = Array.isArray(existingData.batchIds)
            ? existingData.batchIds
            : existingData.batchId
                ? [existingData.batchId]
                : [];
        const mergedBatchIds = Array.from(new Set([...currentBatchIds, targetBatchId].filter(Boolean)));
        batch.update(existingDoc.ref, {
            name: existingData.name || studentName,
            studentId: existingData.studentId || studentId,
            status: "active",
            approvalStatus: "approved",
            approvedAt: nowIso,
            approvedBy: adminEmail,
            batchId: targetBatchId,
            batchIds: mergedBatchIds,
            portalUsername: existingData.portalUsername || portalUsername,
            ...(existingData.portalPasswordHash
                ? {}
                : portalPasswordHash
                    ? { portalPasswordHash }
                    : {}),
            photoURL: str(p.photoURL) || existingData.photoURL || "",
            ...admissionProfile,
            updatedAt: nowIso,
        });
    }
    else {
        const newStudentRef = db.collection("students").doc();
        studentDocId = newStudentRef.id;
        batch.set(newStudentRef, {
            name: studentName,
            email,
            studentId,
            portalUsername,
            portalPasswordHash,
            status: "active",
            approvalStatus: "approved",
            batchId: targetBatchId,
            batchIds: [targetBatchId].filter(Boolean),
            approvedAt: nowIso,
            approvedBy: adminEmail,
            photoURL: str(p.photoURL),
            ...admissionProfile,
            createdAt: nowIso,
            updatedAt: nowIso,
        });
    }
    batch.update(formRef, {
        status: "approved",
        approvalStatus: "approved",
        approvedAt: nowIso,
        approvedBy: adminEmail,
        studentDocId,
        updatedAt: firestore_1.FieldValue.serverTimestamp(),
    });
    if (portalUsername) {
        batch.set(db.collection("usernames").doc(portalUsername), { username: portalUsername, formId, studentDocId, studentId }, { merge: true });
    }
    if (targetBatchId) {
        batch.update(db.collection("batches").doc(targetBatchId), {
            studentCount: firestore_1.FieldValue.increment(1),
        });
    }
    await batch.commit();
    return { studentDocId, status: "approved" };
});
/**
 * Admin rejects an enrollment application. Blocks login for that applicant.
 */
exports.rejectEnrollmentApplication = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError("unauthenticated", "Login required.");
    }
    await (0, coHostAccounts_1.assertFullAdmin)(request.auth.uid);
    const formId = str(request.data?.formId);
    const reason = str(request.data?.reason) || "Application rejected by admin";
    if (!formId) {
        throw new https_1.HttpsError("invalid-argument", "formId is required.");
    }
    const db = admin.firestore();
    const formRef = db.collection("enrollmentForms").doc(formId);
    const formSnap = await formRef.get();
    if (!formSnap.exists) {
        throw new https_1.HttpsError("not-found", "Enrollment application not found.");
    }
    const nowIso = new Date().toISOString();
    const form = formSnap.data() || {};
    const batch = db.batch();
    batch.update(formRef, {
        status: "rejected",
        approvalStatus: "rejected",
        rejectionReason: reason,
        rejectedAt: nowIso,
        rejectedBy: str(request.auth.token?.email) || request.auth.uid,
        updatedAt: firestore_1.FieldValue.serverTimestamp(),
    });
    if (form.studentDocId) {
        batch.update(db.collection("students").doc(str(form.studentDocId)), {
            status: "inactive",
            approvalStatus: "rejected",
            updatedAt: nowIso,
        });
    }
    await batch.commit();
    return { formId, status: "rejected" };
});
/**
 * Admin resets/sets a student's portal username & password (hashed server-side).
 * Admin can never read a hashed password back; only reset it.
 */
exports.setStudentPortalCredentials = (0, https_1.onCall)({ cors: true }, async (request) => {
    if (!request.auth?.uid) {
        throw new https_1.HttpsError("unauthenticated", "Login required.");
    }
    await (0, coHostAccounts_1.assertFullAdmin)(request.auth.uid);
    const studentDocId = str(request.data?.studentDocId);
    const username = str(request.data?.username).toLowerCase();
    const password = str(request.data?.password);
    if (!studentDocId) {
        throw new https_1.HttpsError("invalid-argument", "studentDocId is required.");
    }
    if (!username || username.length < 3) {
        throw new https_1.HttpsError("invalid-argument", "Username must be at least 3 characters.");
    }
    if (!password || password.length < 4) {
        throw new https_1.HttpsError("invalid-argument", "Password must be at least 4 characters.");
    }
    const db = admin.firestore();
    const studentRef = db.collection("students").doc(studentDocId);
    const passwordHash = (0, passwordHash_1.hashPassword)(password);
    await db.runTransaction(async (tx) => {
        const studentSnap = await tx.get(studentRef);
        if (!studentSnap.exists) {
            throw new https_1.HttpsError("not-found", "Student record not found.");
        }
        const oldUsername = str(studentSnap.data()?.portalUsername).toLowerCase();
        if (username !== oldUsername) {
            const reservedRef = db.collection("usernames").doc(username);
            const reservedSnap = await tx.get(reservedRef);
            if (reservedSnap.exists && str(reservedSnap.data()?.studentDocId) !== studentDocId) {
                throw new https_1.HttpsError("already-exists", "This username is already taken.");
            }
            const dupStudents = await db
                .collection("students")
                .where("portalUsername", "==", username)
                .limit(1)
                .get();
            if (!dupStudents.empty && dupStudents.docs[0].id !== studentDocId) {
                throw new https_1.HttpsError("already-exists", "This username is already taken.");
            }
            tx.set(reservedRef, {
                username,
                studentDocId,
                studentId: str(studentSnap.data()?.studentId),
                updatedAt: firestore_1.FieldValue.serverTimestamp(),
            });
            if (oldUsername) {
                tx.delete(db.collection("usernames").doc(oldUsername));
            }
        }
        tx.update(studentRef, {
            portalUsername: username,
            portalPasswordHash: passwordHash,
            portalPassword: firestore_1.FieldValue.delete(),
            updatedAt: new Date().toISOString(),
        });
    });
    return { studentDocId, username };
});
