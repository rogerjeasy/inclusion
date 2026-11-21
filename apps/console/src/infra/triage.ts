// Daily Pulse triage compile: the AI Logic model (ONLY_IN_CLOUD, public guidance only) and the
// Firestore store for `triageCandidates` (security rules: admin only, one shape) and the published
// revision (`triagePrograms/current`, written only by validateTriage).
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from 'firebase/ai';
import type { FirebaseApp } from 'firebase/app';
import { doc, getDoc, serverTimestamp, setDoc, type Firestore } from 'firebase/firestore';
import { triageCompileSchema } from '@inclusion/trials/triage';
import type { TriageStorePort } from '../compile/triage';
import { ModelError, type ModelPort } from '../compile/worker';
import { COMPILE_TIMEOUT_MS, modelErrorCode } from './model';

export function aiLogicTriageCompiler(app: FirebaseApp, modelName: string): ModelPort {
  const model = getGenerativeModel(getAI(app, { backend: new GoogleAIBackend() }), {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: modelName,
      generationConfig: {
        responseMimeType: 'application/json',
        responseJsonSchema: triageCompileSchema() as Record<string, unknown>,
        temperature: 0,
      },
    },
  });
  return {
    async compile(prompt) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const res = await Promise.race([
          model.generateContent(prompt),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new ModelError('TIMEOUT')), COMPILE_TIMEOUT_MS);
          }),
        ]);
        return res.response.text();
      } catch (e) {
        throw e instanceof ModelError ? e : new ModelError(modelErrorCode(e));
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export function firestoreTriageStore(db: Firestore, uid: string): TriageStorePort {
  return {
    async publishedRevision() {
      const d = (await getDoc(doc(db, 'triagePrograms', 'current'))).data();
      return typeof d?.revision === 'number' ? d.revision : null;
    },
    async write(c) {
      await setDoc(doc(db, 'triageCandidates', `r${c.revision}`), {
        revision: c.revision,
        compilerVersion: c.compilerVersion,
        model: c.model,
        program: c.program,
        createdBy: uid,
        createdAt: serverTimestamp(),
      });
    },
  };
}
