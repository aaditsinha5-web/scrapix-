import { 
  collection, 
  query, 
  where, 
  onSnapshot, 
  addDoc, 
  updateDoc, 
  doc, 
  setDoc, 
  serverTimestamp,
  orderBy,
  getDoc
} from 'firebase/firestore';
import { db, auth } from './firebase';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export const subscribeToUserProfile = (userId: string, callback: (data: any) => void) => {
  const userDoc = doc(db, 'users', userId);
  return onSnapshot(userDoc, (snapshot) => {
    if (snapshot.exists()) {
      callback(snapshot.data());
    } else {
      // Create user profile if it doesn't exist
      const newUser = {
        userId,
        displayName: auth.currentUser?.displayName || 'Eco Member',
        email: auth.currentUser?.email || '',
        impactScore: 0,
        lastQuizAt: null,
        avatar: auth.currentUser?.photoURL || '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      setDoc(userDoc, newUser).catch(err => handleFirestoreError(err, OperationType.WRITE, `users/${userId}`));
    }
  }, (err) => handleFirestoreError(err, OperationType.GET, `users/${userId}`));
};

export const subscribeToPickups = (userId: string, callback: (pickups: any[]) => void) => {
  const q = query(
    collection(db, 'pickups'), 
    where('userId', '==', userId),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(q, (snapshot) => {
    const pickups = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    callback(pickups);
  }, (err) => handleFirestoreError(err, OperationType.LIST, 'pickups'));
};

export const addPickupToFirestore = async (pickup: any) => {
  try {
    const pickupCol = collection(db, 'pickups');
    const newDocRef = doc(pickupCol);
    const pickupId = newDocRef.id;

    const pickupData = {
      id: pickupId,
      ...pickup,
      userId: auth.currentUser?.uid,
      status: 'scheduled',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    await setDoc(newDocRef, pickupData);
    return pickupId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'pickups');
  }
};

export const cancelPickupInFirestore = async (pickupId: string) => {
  try {
    const docRef = doc(db, 'pickups', pickupId);
    await updateDoc(docRef, {
      status: 'cancelled',
      updatedAt: serverTimestamp()
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `pickups/${pickupId}`);
  }
};

export const updateUserImpactScore = async (userId: string, points: number, updateQuizTime: boolean = false) => {
  try {
    const userDocRef = doc(db, 'users', userId);
    const userDoc = await getDoc(userDocRef);
    if (userDoc.exists()) {
      const currentScore = userDoc.data().impactScore || 0;
      const updateData: any = {
        impactScore: currentScore + points,
        updatedAt: serverTimestamp()
      };
      if (updateQuizTime) {
        updateData.lastQuizAt = serverTimestamp();
      }
      await updateDoc(userDocRef, updateData);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
  }
};
