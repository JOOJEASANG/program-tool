import fs from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  deleteObject,
  getBytes,
  ref,
  uploadString,
} from 'firebase/storage';

const projectId = 'demo-program-tool';
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: {
      rules: fs.readFileSync('firestore.rules', 'utf8'),
    },
    storage: {
      rules: fs.readFileSync('storage.rules', 'utf8'),
    },
  });
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
});

after(async () => {
  await env.cleanup();
});

async function seedPermission(uid, status = 'approved') {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(
      doc(context.firestore(), 'user_permissions', uid),
      { status }
    );
  });
}

async function seedApprovedUser(uid = 'approved-user') {
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(
      doc(context.firestore(), 'user_permissions', uid),
      { status: 'approved' }
    );
    await setDoc(
      doc(context.firestore(), 'cover_templates', 'public-template'),
      { name: '이전 공개 템플릿', isPublic: true }
    );
    await setDoc(
      doc(context.firestore(), 'cover_templates', 'private-template'),
      { name: '이전 비공개 템플릿', isPublic: false }
    );
    await uploadString(
      ref(context.storage(), 'cover_templates/public-template/legacy.png'),
      'legacy-image',
      'raw',
      { contentType: 'image/png' }
    );
  });
}

test('approved users cannot read retired administrator-provided image records', async () => {
  await seedApprovedUser();
  const db = env.authenticatedContext(
    'approved-user',
    { email: 'approved@example.com' }
  ).firestore();

  await assertFails(getDoc(doc(db, 'cover_templates', 'public-template')));
  await assertFails(
    getDocs(query(collection(db, 'cover_templates'), orderBy('name')))
  );
  await assertFails(
    getDocs(query(
      collection(db, 'cover_templates'),
      where('isPublic', '==', true),
      orderBy('name')
    ))
  );
});

test('members cannot create or update retired administrator-provided image records', async () => {
  await seedApprovedUser();
  const db = env.authenticatedContext(
    'approved-user',
    { email: 'approved@example.com' }
  ).firestore();

  await assertFails(
    setDoc(doc(db, 'cover_templates', 'new-template'), { name: '새 제공 이미지', isPublic: true })
  );
  await assertFails(
    updateDoc(doc(db, 'cover_templates', 'public-template'), { name: '변경 시도' })
  );
});

test('administrators can inspect and delete retired records but cannot create replacements', async () => {
  await seedApprovedUser();
  const db = env.authenticatedContext(
    'admin-user',
    { email: 'admin@example.com', admin: true }
  ).firestore();

  await assertSucceeds(getDoc(doc(db, 'cover_templates', 'public-template')));
  await assertFails(
    setDoc(doc(db, 'cover_templates', 'replacement-template'), { name: '새 제공 이미지', isPublic: true })
  );
  await assertSucceeds(deleteDoc(doc(db, 'cover_templates', 'private-template')));
});

test('retired provider storage is not member-readable or writable and remains admin-deletable', async () => {
  await seedApprovedUser();
  const memberStorage = env.authenticatedContext(
    'approved-user',
    { email: 'approved@example.com' }
  ).storage();
  const adminStorage = env.authenticatedContext(
    'admin-user',
    { email: 'admin@example.com', admin: true }
  ).storage();
  const path = 'cover_templates/public-template/legacy.png';

  await assertFails(getBytes(ref(memberStorage, path)));
  await assertFails(
    uploadString(
      ref(memberStorage, 'cover_templates/public-template/member.png'),
      'member-image',
      'raw',
      { contentType: 'image/png' }
    )
  );
  await assertSucceeds(getBytes(ref(adminStorage, path)));
  await assertFails(
    uploadString(
      ref(adminStorage, 'cover_templates/public-template/replacement.png'),
      'admin-image',
      'raw',
      { contentType: 'image/png' }
    )
  );
  await assertSucceeds(deleteObject(ref(adminStorage, path)));
});

test('administrator email list alone grants no Firestore or Storage privileges', async () => {
  await seedApprovedUser();
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(
      doc(context.firestore(), 'settings', 'admin'),
      { emails: ['admin@example.com'] }
    );
  });
  const emailOnlyContext = env.authenticatedContext(
    'admin-user',
    { email: 'admin@example.com' }
  );

  await assertFails(
    getDoc(doc(emailOnlyContext.firestore(), 'cover_templates', 'public-template'))
  );
  await assertFails(
    getBytes(ref(
      emailOnlyContext.storage(),
      'cover_templates/public-template/legacy.png'
    ))
  );
});

test('temporary PDF input is approved owner-only and bounded to the expected path shape', async () => {
  await seedApprovedUser();
  const ownerStorage = env.authenticatedContext(
    'approved-user',
    { email: 'approved@example.com' }
  ).storage();
  const otherStorage = env.authenticatedContext(
    'other-user',
    { email: 'other@example.com' }
  ).storage();
  const valid = ref(
    ownerStorage,
    'pdf_temp/approved-user/session-1/source.pdf'
  );
  const validPreflight = ref(
    ownerStorage,
    'preflight_temp/approved-user/session-1/source.pdf'
  );

  await assertSucceeds(
    uploadString(valid, '%PDF-test', 'raw', { contentType: 'application/pdf' })
  );
  await assertSucceeds(
    uploadString(validPreflight, '%PDF-test', 'raw', { contentType: 'application/pdf' })
  );
  await assertFails(
    uploadString(
      ref(ownerStorage, 'pdf_temp/approved-user/source.pdf'),
      '%PDF-test',
      'raw',
      { contentType: 'application/pdf' }
    )
  );
  await assertFails(
    uploadString(
      ref(ownerStorage, 'pdf_temp/approved-user/session-2/not-pdf.pdf'),
      'not-a-pdf',
      'raw',
      { contentType: 'text/plain' }
    )
  );
  await assertFails(
    uploadString(
      ref(otherStorage, 'pdf_temp/approved-user/session-2/hijack.pdf'),
      '%PDF-test',
      'raw',
      { contentType: 'application/pdf' }
    )
  );
  await assertFails(
    getBytes(ref(otherStorage, 'pdf_temp/approved-user/session-1/source.pdf'))
  );
});

test('pending signed-in users cannot stage or access temporary PDF work', async () => {
  await seedPermission('pending-user', 'pending');
  await env.withSecurityRulesDisabled(async context => {
    await uploadString(
      ref(context.storage(), 'pdf_temp/pending-user/session-1/existing.pdf'),
      '%PDF-existing',
      'raw',
      { contentType: 'application/pdf' }
    );
  });
  const pendingStorage = env.authenticatedContext(
    'pending-user',
    { email: 'pending@example.com' }
  ).storage();

  await assertFails(
    uploadString(
      ref(pendingStorage, 'pdf_temp/pending-user/session-1/source.pdf'),
      '%PDF-test',
      'raw',
      { contentType: 'application/pdf' }
    )
  );
  await assertFails(
    uploadString(
      ref(pendingStorage, 'preflight_temp/pending-user/session-1/source.pdf'),
      '%PDF-test',
      'raw',
      { contentType: 'application/pdf' }
    )
  );
  await assertFails(
    getBytes(ref(pendingStorage, 'pdf_temp/pending-user/session-1/existing.pdf'))
  );
  await assertFails(
    deleteObject(ref(pendingStorage, 'pdf_temp/pending-user/session-1/existing.pdf'))
  );
});

test('unauthenticated users cannot use temporary PDF staging', async () => {
  const publicStorage = env.unauthenticatedContext().storage();

  await assertFails(
    uploadString(
      ref(publicStorage, 'pdf_temp/public-user/session-1/source.pdf'),
      '%PDF-test',
      'raw',
      { contentType: 'application/pdf' }
    )
  );
  await assertFails(
    uploadString(
      ref(publicStorage, 'preflight_temp/public-user/session-1/source.pdf'),
      '%PDF-test',
      'raw',
      { contentType: 'application/pdf' }
    )
  );
});

test('generated results are server-created and owner-readable/deletable independent of approval state', async () => {
  await seedPermission('pending-user', 'pending');
  const path = 'pdf_results/pending-user/result-1/output.pdf';
  await env.withSecurityRulesDisabled(async context => {
    await uploadString(
      ref(context.storage(), path),
      '%PDF-result',
      'raw',
      { contentType: 'application/pdf' }
    );
  });

  const ownerStorage = env.authenticatedContext(
    'pending-user',
    { email: 'pending@example.com' }
  ).storage();
  const otherStorage = env.authenticatedContext(
    'other-user',
    { email: 'other@example.com' }
  ).storage();

  await assertSucceeds(getBytes(ref(ownerStorage, path)));
  await assertFails(getBytes(ref(otherStorage, path)));
  await assertFails(
    uploadString(
      ref(ownerStorage, 'pdf_results/pending-user/result-2/output.pdf'),
      '%PDF-client',
      'raw',
      { contentType: 'application/pdf' }
    )
  );
  await assertSucceeds(deleteObject(ref(ownerStorage, path)));
});

test('professional program suite is public-readable and admin-writable only', async () => {
  const suitePath = 'settings/professional_program_suite';
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), suitePath), {
      version: 1,
      programs: [{ id: 'design-editor', name: '디자인 편집기' }],
    });
  });

  const publicDb = env.unauthenticatedContext().firestore();
  const memberDb = env.authenticatedContext(
    'approved-user',
    { email: 'approved@example.com' }
  ).firestore();
  const adminDb = env.authenticatedContext(
    'admin-user',
    { email: 'admin@example.com', admin: true }
  ).firestore();

  await assertSucceeds(getDoc(doc(publicDb, suitePath)));
  await assertFails(updateDoc(doc(memberDb, suitePath), { version: 2 }));
  await assertSucceeds(updateDoc(doc(adminDb, suitePath), { version: 2 }));
});

test('cloud design metadata is owner-only, approved-only and schema bounded', async () => {
  await seedPermission('design-owner', 'approved');
  const ownerDb = env.authenticatedContext('design-owner', { email: 'owner@example.com' }).firestore();
  const otherDb = env.authenticatedContext('other-user', { email: 'other@example.com' }).firestore();
  const refPath = 'users/design-owner/design_projects/design_alpha';
  const createdAt = new Date('2026-08-22T14:00:00Z');
  const metadata = {
    id: 'design_alpha',
    name: '행사 포스터',
    presetId: 'poster-a3',
    width: 297,
    height: 420,
    storagePath: 'design_projects/design-owner/design_alpha/rev_one.design.json',
    size: 2048,
    createdAt,
    updatedAt: createdAt,
  };

  await assertSucceeds(setDoc(doc(ownerDb, refPath), metadata));
  await assertSucceeds(getDoc(doc(ownerDb, refPath)));
  await assertFails(getDoc(doc(otherDb, refPath)));
  await assertFails(setDoc(doc(otherDb, 'users/design-owner/design_projects/design_hijack'), {
    ...metadata,
    id: 'design_hijack',
    storagePath: 'design_projects/design-owner/design_hijack/rev_one.design.json',
  }));
  await assertFails(updateDoc(doc(ownerDb, refPath), { createdAt: new Date('2026-08-23T00:00:00Z') }));
  await assertFails(setDoc(doc(ownerDb, 'users/design-owner/design_projects/design_extra'), {
    ...metadata,
    id: 'design_extra',
    storagePath: 'design_projects/design-owner/design_extra/rev_one.design.json',
    unexpected: true,
  }));
  await assertSucceeds(updateDoc(doc(ownerDb, refPath), { name: '수정 포스터', updatedAt: new Date('2026-08-22T15:00:00Z') }));
  await assertSucceeds(deleteDoc(doc(ownerDb, refPath)));
});

test('saved cover prompts are owner-only, approved-only, bounded and capped at 30 slots', async () => {
  await seedPermission('prompt-owner', 'approved');
  await seedPermission('prompt-other', 'approved');
  await seedPermission('prompt-pending', 'pending');
  const ownerDb = env.authenticatedContext('prompt-owner', { email: 'owner@example.com' }).firestore();
  const otherDb = env.authenticatedContext('prompt-other', { email: 'other@example.com' }).firestore();
  const pendingDb = env.authenticatedContext('prompt-pending', { email: 'pending@example.com' }).firestore();
  const folder = 'users/prompt-owner/cover_prompts';
  const createdAt = new Date('2026-12-24T00:00:00Z');
  const prompt = {
    id: 'p00',
    name: '아침 산',
    preset: 'report',
    request: '해 뜨는 산 능선\n따뜻한 아이보리',
    title: 'top',
    quality: 'standard',
    thumb: 'data:image/jpeg;base64,' + '/9j/4AAQ'.repeat(4000),
    createdAt,
    updatedAt: createdAt,
  };

  await assertSucceeds(setDoc(doc(ownerDb, folder, 'p00'), prompt));
  await assertSucceeds(setDoc(doc(ownerDb, folder, 'p29'), { ...prompt, id: 'p29', request: '', thumb: '' }));
  await assertSucceeds(getDocs(query(collection(ownerDb, folder), orderBy('updatedAt', 'desc'))));
  await assertSucceeds(updateDoc(doc(ownerDb, folder, 'p00'), { name: '아침 산 표준', updatedAt: new Date('2026-12-25T00:00:00Z') }));
  await assertFails(updateDoc(doc(ownerDb, folder, 'p00'), { createdAt: new Date('2026-12-25T00:00:00Z') }));

  await assertFails(getDocs(collection(otherDb, folder)));
  await assertFails(setDoc(doc(otherDb, folder, 'p01'), { ...prompt, id: 'p01' }));
  await assertFails(setDoc(doc(pendingDb, 'users/prompt-pending/cover_prompts/p00'), prompt));

  for (const [slot, change] of [
    ['p30', {}], ['p1', {}], ['extra', {}],
    ['p01', { id: 'p02' }], ['p01', { name: '' }], ['p01', { name: '가'.repeat(61) }],
    ['p01', { request: '가'.repeat(2001) }], ['p01', { title: 'left' }], ['p01', { quality: 'ultra' }], ['p01', { preset: 'a/b' }],
    ['p01', { thumb: 'https://example.com/a.jpg' }], ['p01', { thumb: 'data:image/jpeg;base64,' + 'A'.repeat(60000) }],
    ['p01', { createdAt: 1 }], ['p01', { unexpected: true }],
  ]) {
    await assertFails(setDoc(doc(ownerDb, folder, slot), { ...prompt, id: slot, ...change }));
  }

  await assertFails(deleteDoc(doc(otherDb, folder, 'p00')));
  await assertSucceeds(deleteDoc(doc(ownerDb, folder, 'p00')));
});

test('pending design owners cannot read or save cloud projects', async () => {
  await seedPermission('pending-design-owner', 'pending');
  const refPath = 'users/pending-design-owner/design_projects/design_alpha';
  const createdAt = new Date('2026-08-22T14:00:00Z');
  const metadata = {
    id: 'design_alpha',
    name: '행사 포스터',
    presetId: 'poster-a3',
    width: 297,
    height: 420,
    storagePath: 'design_projects/pending-design-owner/design_alpha/rev_one.design.json',
    size: 2048,
    createdAt,
    updatedAt: createdAt,
  };
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), refPath), metadata);
    await uploadString(
      ref(context.storage(), metadata.storagePath),
      '{"format":"program-studio-design-project"}',
      'raw',
      {
        contentType: 'application/json',
        customMetadata: {
          ownerUid: 'pending-design-owner',
          format: 'program-studio-design-project',
        },
      }
    );
  });

  const db = env.authenticatedContext('pending-design-owner', { email: 'pending@example.com' }).firestore();
  const storage = env.authenticatedContext('pending-design-owner', { email: 'pending@example.com' }).storage();

  await assertFails(getDoc(doc(db, refPath)));
  await assertFails(setDoc(doc(db, 'users/pending-design-owner/design_projects/design_beta'), {
    ...metadata,
    id: 'design_beta',
    storagePath: 'design_projects/pending-design-owner/design_beta/rev_one.design.json',
  }));
  await assertFails(getBytes(ref(storage, metadata.storagePath)));
  await assertFails(uploadString(
    ref(storage, 'design_projects/pending-design-owner/design_alpha/rev_two.design.json'),
    '{}',
    'raw',
    {
      contentType: 'application/json',
      customMetadata: {
        ownerUid: 'pending-design-owner',
        format: 'program-studio-design-project',
      },
    }
  ));
  await assertSucceeds(deleteDoc(doc(db, refPath)));
  await assertSucceeds(deleteObject(ref(storage, metadata.storagePath)));
});

test('cloud design storage is owner-only, approved-only and validates json metadata', async () => {
  await seedPermission('design-owner', 'approved');
  const ownerStorage = env.authenticatedContext('design-owner', { email: 'owner@example.com' }).storage();
  const otherStorage = env.authenticatedContext('other-user', { email: 'other@example.com' }).storage();
  // Use a distinct project/revision path from the immutability regression suite.
  // This test covers authorization and metadata validation, while the hardening
  // suite separately verifies that an existing revision cannot be overwritten.
  const path = 'design_projects/design-owner/design_rules/rev_access.design.json';
  const validMetadata = {
    contentType: 'application/json',
    customMetadata: {
      ownerUid: 'design-owner',
      format: 'program-studio-design-project',
    },
  };

  await assertSucceeds(uploadString(ref(ownerStorage, path), '{"format":"program-studio-design-project"}', 'raw', validMetadata));
  await assertSucceeds(getBytes(ref(ownerStorage, path)));
  await assertFails(getBytes(ref(otherStorage, path)));
  await assertFails(uploadString(
    ref(otherStorage, 'design_projects/design-owner/design_rules/rev_other.design.json'),
    '{}',
    'raw',
    validMetadata
  ));
  await assertFails(uploadString(
    ref(ownerStorage, 'design_projects/design-owner/design_rules/rev_bad.design.json'),
    '{}',
    'raw',
    { contentType: 'text/plain', customMetadata: { ownerUid: 'design-owner', format: 'program-studio-design-project' } }
  ));
  await assertFails(uploadString(
    ref(ownerStorage, 'design_projects/design-owner/design_rules/rev_missing.design.json'),
    '{}',
    'raw',
    { contentType: 'application/json' }
  ));
  await assertSucceeds(deleteObject(ref(ownerStorage, path)));
});

test('AI design gallery private metadata and source images stay owner-only', async () => {
  await seedPermission('gallery-owner', 'approved');
  await seedPermission('gallery-other', 'approved');
  const ownerContext = env.authenticatedContext('gallery-owner', { email: 'gallery@example.com' });
  const otherContext = env.authenticatedContext('gallery-other', { email: 'other@example.com' });
  const ownerDb = ownerContext.firestore();
  const otherDb = otherContext.firestore();
  const ownerStorage = ownerContext.storage();
  const otherStorage = otherContext.storage();
  const designId = 'design_gallery01';
  const imagePath = 'ai_design_gallery/gallery-owner/' + designId + '/preview.jpg';
  const metadataPath = 'users/gallery-owner/ai_design_gallery/' + designId;
  const metadata = {
    id: designId,
    title: '2026 천안마을교육 운영사례집',
    prompt: '화이트 배경에 얇은 파스텔 블루 라인을 사용한 클린 리포트 표지',
    presetId: 'premium',
    presetName: '클린 리포트',
    coverMode: 'front',
    qualityMode: 'standard',
    trimWidth: 210,
    trimHeight: 297,
    imagePath,
    createdAt: new Date('2026-09-18T07:30:00Z'),
  };

  await assertSucceeds(setDoc(doc(ownerDb, metadataPath), metadata));

  const savedDesignId = 'design_gallery_saved';
  const savedImagePath = 'ai_design_gallery/gallery-owner/' + savedDesignId + '/preview.jpg';
  const savedBackgroundPath = 'ai_design_gallery/gallery-owner/' + savedDesignId + '/background.jpg';
  const savedPublicPreviewPath = 'ai_design_public_gallery/gallery-owner/' + savedDesignId + '/preview.jpg';
  const savedMetadataPath = 'users/gallery-owner/ai_design_gallery/' + savedDesignId;
  await assertSucceeds(setDoc(doc(ownerDb, savedMetadataPath), {
    ...metadata,
    id: savedDesignId,
    imagePath: savedImagePath,
    backgroundPath: savedBackgroundPath,
    publicPreviewPath: savedPublicPreviewPath,
    stateJson: '{"preset":"report","coverMode":"front"}',
  }));
  await assertFails(getDoc(doc(otherDb, savedMetadataPath)));

  for (const coverMode of ['back', 'frontBack', 'spread']) {
    const modeDesignId = 'design_gallery_' + coverMode;
    const modeImagePath = 'ai_design_gallery/gallery-owner/' + modeDesignId + '/preview.jpg';
    const modeMetadataPath = 'users/gallery-owner/ai_design_gallery/' + modeDesignId;
    await assertSucceeds(setDoc(doc(ownerDb, modeMetadataPath), {
      ...metadata,
      id: modeDesignId,
      coverMode,
      imagePath: modeImagePath,
    }));
    await assertSucceeds(deleteDoc(doc(ownerDb, modeMetadataPath)));
  }

  await assertFails(setDoc(doc(ownerDb, 'users/gallery-owner/ai_design_gallery/design_gallery_invalid'), {
    ...metadata,
    id: 'design_gallery_invalid',
    coverMode: 'invalid',
    imagePath: 'ai_design_gallery/gallery-owner/design_gallery_invalid/preview.jpg',
  }));

  await assertSucceeds(getDoc(doc(ownerDb, metadataPath)));
  await assertFails(getDoc(doc(otherDb, metadataPath)));
  await assertFails(updateDoc(doc(ownerDb, metadataPath), { title: '변경 금지' }));

  await assertSucceeds(uploadString(
    ref(ownerStorage, imagePath),
    'fake-jpeg-data',
    'raw',
    {
      contentType: 'image/jpeg',
      customMetadata: {
        ownerUid: 'gallery-owner',
        purpose: 'ai-design-gallery-preview',
        designId,
      },
    }
  ));
  await assertSucceeds(getBytes(ref(ownerStorage, imagePath)));
  await assertFails(getBytes(ref(otherStorage, imagePath)));

  await assertSucceeds(uploadString(
    ref(ownerStorage, savedBackgroundPath),
    'fake-background-data',
    'raw',
    {
      contentType: 'image/jpeg',
      customMetadata: {
        ownerUid: 'gallery-owner',
        purpose: 'ai-design-gallery-background',
        designId: savedDesignId,
      },
    }
  ));
  await assertSucceeds(getBytes(ref(ownerStorage, savedBackgroundPath)));
  await assertFails(getBytes(ref(otherStorage, savedBackgroundPath)));

  await assertFails(uploadString(
    ref(otherStorage, 'ai_design_gallery/gallery-owner/design_gallery02/preview.jpg'),
    'fake-jpeg-data',
    'raw',
    {
      contentType: 'image/jpeg',
      customMetadata: {
        ownerUid: 'gallery-owner',
        purpose: 'ai-design-gallery-preview',
        designId: 'design_gallery02',
      },
    }
  ));
  await assertSucceeds(deleteObject(ref(ownerStorage, imagePath)));
  await assertSucceeds(deleteObject(ref(ownerStorage, savedBackgroundPath)));
  await assertSucceeds(deleteDoc(doc(ownerDb, savedMetadataPath)));
  await assertSucceeds(deleteDoc(doc(ownerDb, metadataPath)));
});

test('AI design public gallery is readable by approved members but writable only by its owner', async () => {
  await seedPermission('public-gallery-owner', 'approved');
  await seedPermission('public-gallery-member', 'approved');
  const ownerContext = env.authenticatedContext('public-gallery-owner', { email: 'owner@example.com' });
  const memberContext = env.authenticatedContext('public-gallery-member', { email: 'member@example.com' });
  const pendingContext = env.authenticatedContext('public-gallery-pending', { email: 'pending@example.com' });
  const publicContext = env.unauthenticatedContext();
  const ownerDb = ownerContext.firestore();
  const memberDb = memberContext.firestore();
  const pendingDb = pendingContext.firestore();
  const publicDb = publicContext.firestore();
  const ownerStorage = ownerContext.storage();
  const memberStorage = memberContext.storage();
  const pendingStorage = pendingContext.storage();
  const publicStorage = publicContext.storage();
  const designId = 'design_public01';
  const imagePath = 'ai_design_public_gallery/public-gallery-owner/' + designId + '/preview.jpg';
  const metadataPath = 'ai_design_public_gallery/' + designId;
  const metadata = {
    id: designId,
    ownerUid: 'public-gallery-owner',
    prompt: '세련된 에디토리얼 그리드와 딥티얼 포인트를 사용하는 보고서 표지',
    presetId: 'report',
    presetName: '보고서',
    coverMode: 'spread',
    qualityMode: 'standard',
    trimWidth: 210,
    trimHeight: 297,
    imagePath,
    visualMode: 'editorial',
    colorIntensity: 'refined',
    designMood: 'trust',
    primaryColor: '#315c8c',
    textColor: '#ffffff',
    promptLanguage: 'ko',
    createdAt: new Date('2026-09-22T06:20:00Z'),
  };

  await assertSucceeds(setDoc(doc(ownerDb, metadataPath), metadata));
  await assertSucceeds(getDoc(doc(ownerDb, metadataPath)));
  await assertSucceeds(getDoc(doc(memberDb, metadataPath)));
  await assertFails(getDoc(doc(pendingDb, metadataPath)));
  await assertFails(getDoc(doc(publicDb, metadataPath)));
  await assertFails(updateDoc(doc(ownerDb, metadataPath), { designMood: 'dynamic' }));
  await assertFails(setDoc(doc(memberDb, 'ai_design_public_gallery/design_public02'), {
    ...metadata,
    id: 'design_public02',
    ownerUid: 'public-gallery-owner',
    imagePath: 'ai_design_public_gallery/public-gallery-owner/design_public02/preview.jpg',
  }));

  await assertSucceeds(uploadString(
    ref(ownerStorage, imagePath),
    'safe-preview',
    'raw',
    {
      contentType: 'image/jpeg',
      customMetadata: {
        ownerUid: 'public-gallery-owner',
        purpose: 'ai-design-public-preview',
        designId,
      },
    }
  ));
  await assertSucceeds(getBytes(ref(memberStorage, imagePath)));
  await assertFails(getBytes(ref(pendingStorage, imagePath)));
  await assertFails(getBytes(ref(publicStorage, imagePath)));
  await assertFails(uploadString(
    ref(memberStorage, 'ai_design_public_gallery/public-gallery-owner/design_public02/preview.jpg'),
    'hijack',
    'raw',
    {
      contentType: 'image/jpeg',
      customMetadata: {
        ownerUid: 'public-gallery-owner',
        purpose: 'ai-design-public-preview',
        designId: 'design_public02',
      },
    }
  ));

  await assertSucceeds(deleteObject(ref(ownerStorage, imagePath)));
  await assertSucceeds(deleteDoc(doc(ownerDb, metadataPath)));
});


test('gallery originals preserve PNG/WebP privately and reject foreign paths or MIME', async () => {
  await seedPermission('original-owner');await seedPermission('original-other');
  const owner=env.authenticatedContext('original-owner'),other=env.authenticatedContext('original-other');
  const designId='design_original01',prefix='ai_design_gallery/original-owner/'+designId+'/';
  for(const [file,type,purpose] of [['background.original','image/webp','ai-design-gallery-background'],['logo.original','image/png','ai-design-gallery-logo']]){
    await assertSucceeds(uploadString(ref(owner.storage(),prefix+file),'original bytes','raw',{contentType:type,customMetadata:{ownerUid:'original-owner',designId,purpose}}));
    await assertSucceeds(getBytes(ref(owner.storage(),prefix+file)));
    await assertFails(getBytes(ref(other.storage(),prefix+file)));
    await assertFails(getBytes(ref(env.unauthenticatedContext().storage(),prefix+file)));
  }
  const metadata={id:designId,title:'원본 보관',prompt:'',presetId:'report',presetName:'보고서',coverMode:'front',qualityMode:'standard',trimWidth:210,trimHeight:297,imagePath:prefix+'preview.jpg',backgroundPath:prefix+'background.original',logoPath:prefix+'logo.original',createdAt:new Date()};
  const path='users/original-owner/ai_design_gallery/'+designId;
  await assertSucceeds(setDoc(doc(owner.firestore(),path),metadata));
  await assertFails(getDoc(doc(other.firestore(),path)));
  const badId='design_original02',badPrefix='ai_design_gallery/original-owner/'+badId+'/';
  await assertFails(setDoc(doc(owner.firestore(),'users/original-owner/ai_design_gallery/'+badId),{...metadata,id:badId,imagePath:badPrefix+'preview.jpg',backgroundPath:badPrefix+'background.original',logoPath:'ai_design_gallery/original-other/'+badId+'/logo.original'}));
  await assertFails(uploadString(ref(owner.storage(),badPrefix+'logo.original'),'bad','raw',{contentType:'image/svg+xml',customMetadata:{ownerUid:'original-owner',designId:badId,purpose:'ai-design-gallery-logo'}}));
  await assertFails(uploadString(ref(other.storage(),badPrefix+'logo.original'),'bad','raw',{contentType:'image/png',customMetadata:{ownerUid:'original-owner',designId:badId,purpose:'ai-design-gallery-logo'}}));
});
