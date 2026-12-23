import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The env module is parsed on import: switch the CRM sync on for this file only.
vi.hoisted(() => {
  process.env.GHL_PRT = 'pit-test-token';
  process.env.GHL_LOCATION_ID = 'loc_TEST';
  process.env.FRONTEND_URL = 'https://glscapesinc.com';
});

const { syncLeadToGhl } = await import('../contact-sync.js');
const { resetTagCache } = await import('../tags.js');
const { LEAD_FIELDS, coerceValue, matchFields, resetFieldMap } = await import('../custom-fields.js');
const { describeSource, leadFieldValues, leadFromAnswers, leadSourceOption, leadTags, splitAddress, toE164 } =
  await import('../lead.js');

const meta = {
  pageUrl: 'https://glscapesinc.com/pavers-service/',
  ip: '203.0.113.7',
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
};

const quickLead = () =>
  leadFromAnswers({
    formKey: 'service-estimate',
    formName: 'Pavers service estimate',
    answers: [
      { key: 'name', label: 'Full Name', value: 'Jane van Dyke' },
      { key: 'phone', label: 'Phone', value: '(415) 555-0123' },
      { key: 'email', label: 'Email', value: 'Jane@Example.com' },
      { key: 'address', label: 'Address', value: '123 Main St, Daly City, CA 94015' },
      { key: 'project', label: 'What type of project is this?', value: 'Pavers' },
      { key: 'gateCode', label: 'Gate code', value: '4411' },
    ],
    submissionId: '665f00000000000000000001',
    submittedAt: new Date('2026-12-16T10:00:00Z'),
    meta,
    attribution: {
      utmSource: 'google',
      utmMedium: 'cpc',
      utmCampaign: 'pavers-bay-area',
      gclid: 'Cj0KCQ',
      landingPage: 'https://glscapesinc.com/pavers-service/?gclid=Cj0KCQ',
    },
  });

describe('lead mapping', () => {
  it('normalises phone numbers to E.164', () => {
    expect(toE164('(415) 555-0123')).toBe('+14155550123');
    expect(toE164('1 415 555 0123')).toBe('+14155550123');
    expect(toE164('+44 20 7946 0958')).toBe('+442079460958');
    expect(toE164('12')).toBeUndefined();
  });

  it('splits US addresses and keeps anything else whole', () => {
    expect(splitAddress('123 Main St, Daly City, CA 94015')).toEqual({
      address1: '123 Main St',
      city: 'Daly City',
      state: 'CA',
      postalCode: '94015',
      country: 'US',
    });
    expect(splitAddress('Apt 4, 99 Ocean Ave, San Francisco, ca, 94112, USA')).toMatchObject({
      city: 'San Francisco',
      state: 'CA',
      postalCode: '94112',
    });
    expect(splitAddress('')).toBeUndefined();
  });

  it('splits addresses typed without commas, with state names, or only partly', () => {
    const us = { country: 'US' };
    // No commas at all
    expect(splitAddress('123 Main St Daly City CA 94015')).toEqual({
      address1: '123 Main St',
      city: 'Daly City',
      state: 'CA',
      postalCode: '94015',
      ...us,
    });
    expect(splitAddress('45 Oak Ave Apt 2 San Jose CA')).toEqual({
      address1: '45 Oak Ave Apt 2',
      city: 'San Jose',
      state: 'CA',
      ...us,
    });
    // Full state name, any case, with a country
    expect(splitAddress('77 Pine Road, San Mateo, california 94401, United States')).toEqual({
      address1: '77 Pine Road',
      city: 'San Mateo',
      state: 'CA',
      postalCode: '94401',
      ...us,
    });
    // No state, only a ZIP
    expect(splitAddress('9 Elm Dr, Fremont 94536')).toEqual({
      address1: '9 Elm Dr',
      city: 'Fremont',
      postalCode: '94536',
      ...us,
    });
    // City only (what address autocomplete gives for a town)
    expect(splitAddress('New York, NY, USA')).toEqual({ city: 'New York', state: 'NY', ...us });
    expect(splitAddress('Brooklyn, New York')).toEqual({ city: 'Brooklyn', state: 'NY', ...us });
    expect(splitAddress('Daly City 94015')).toEqual({ city: 'Daly City', postalCode: '94015', ...us });
    // ZIP or state only
    expect(splitAddress('94015')).toEqual({ postalCode: '94015', ...us });
    // A state code must be a whole word: "Glendale" is not "...LE", "Main" is not "...IN"
    expect(splitAddress('12 Main')).toEqual({ address1: '12 Main' });
    // Text it cannot read stays whole in the street field
    expect(splitAddress('Quibusdam quod atque')).toEqual({ address1: 'Quibusdam quod atque' });
    expect(splitAddress('123 Main St 94015')).toEqual({
      address1: '123 Main St',
      postalCode: '94015',
      ...us,
    });
  });

  it('maps website answers, keeping unknown ones in the answers text', () => {
    const lead = quickLead();
    expect(lead).toMatchObject({
      firstName: 'Jane',
      lastName: 'van Dyke',
      email: 'Jane@Example.com',
      phone: '(415) 555-0123',
    });
    expect(lead.details.serviceType).toBe('Pavers');
    const values = leadFieldValues(lead);
    expect(values).toMatchObject({
      leadSource: 'Google Ads',
      trafficChannel: 'Paid Search',
      formName: 'Pavers service estimate',
      pageUrl: meta.pageUrl,
      utmCampaign: 'pavers-bay-area',
      gclid: 'Cj0KCQ',
      ipAddress: '203.0.113.7',
      device: 'Mobile · Safari · iOS',
      serviceType: 'Pavers',
      submittedAt: '2026-12-16',
    });
    expect(values.formAnswers).toContain('Gate code: 4411');
    expect(values).not.toHaveProperty('budget');
    expect(leadTags(lead)).toEqual(['website_new_lead', 'service form']);
  });

  it('names the lead source from click ids, UTM tags or the referrer', () => {
    expect(describeSource({ utmSource: 'facebook', utmMedium: 'paid_social' })).toEqual({
      leadSource: 'facebook / paid_social',
      channel: 'Paid Social',
    });
    expect(describeSource({ utmSource: 'google', utmMedium: 'cpc' })).toEqual({
      leadSource: 'google / cpc',
      channel: 'Paid Search',
    });
    expect(describeSource({ utmSource: 'google', utmMedium: 'organic' }).channel).toBe('Organic Search');
    expect(describeSource({ utmSource: 'newsletter', utmMedium: 'email' }).channel).toBe('Email');
    expect(describeSource({ referrer: 'https://www.google.com/' })).toEqual({
      leadSource: 'Organic Search - Google',
      channel: 'Organic Search',
    });
    expect(describeSource({ referrer: 'https://chatgpt.com/' }).leadSource).toBe('AI Assistant - ChatGPT');
    expect(describeSource({ referrer: 'https://glscapesinc.com/about-us/' })).toEqual({
      leadSource: 'Direct',
      channel: 'Direct',
    });
    expect(describeSource(undefined)).toEqual({ leadSource: 'Direct', channel: 'Direct' });
  });
});

describe('custom fields', () => {
  it('uses the old GHL form fields by exact key before any name, each at most once', () => {
    // Shapes from the real GLScapes location.
    const { fields, unmatched } = matchFields(LEAD_FIELDS, [
      {
        id: 'pt',
        name: 'Project Type',
        fieldKey: 'contact.project_type',
        dataType: 'SINGLE_OPTIONS',
        picklistOptions: ['Residential', 'Commercial'],
      },
      {
        id: 'wp',
        name: 'What type of project is this?',
        fieldKey: 'contact.what_type_of_project_is_this',
        dataType: 'SINGLE_OPTIONS',
        picklistOptions: ['Turf and Sod', 'Pavers'],
      },
      { id: 'c1', name: 'Comments', fieldKey: 'contact.comments', dataType: 'LARGE_TEXT' },
      { id: 'c2', name: 'Comments', fieldKey: 'contact.comments_estimate', dataType: 'LARGE_TEXT' },
      {
        id: 'ls',
        name: 'Lead Source',
        fieldKey: 'contact.lead_source',
        dataType: 'SINGLE_OPTIONS',
        picklistOptions: ['Website', 'Google'],
      },
      { id: 'pl', name: 'Page Link ', fieldKey: 'contact.page_link', dataType: 'TEXT' },
      {
        id: 'op',
        name: 'Lead Source Detail',
        fieldKey: 'contact.lsd',
        dataType: 'TEXT',
        model: 'opportunity',
      },
      { id: 'utm', name: 'utm_campaign', fieldKey: 'contact.utm_campaign', dataType: 'TEXT' },
    ]);
    expect(fields.serviceType).toMatchObject({
      id: 'wp',
      created: false,
      options: ['Turf and Sod', 'Pavers'],
    });
    expect(Object.values(fields).some((field) => field.id === 'pt')).toBe(false);
    expect(fields.contactComments?.id).toBe('c1');
    expect(fields.estimateComments?.id).toBe('c2');
    expect(fields.leadSourceOption?.id).toBe('ls');
    expect(fields.leadSource).toBeUndefined();
    expect(fields.pageUrl?.id).toBe('pl');
    expect(fields.utmCampaign?.id).toBe('utm');
    expect(unmatched.map((def) => def.key)).toEqual(
      expect.arrayContaining(['ipAddress', 'leadSource', 'careerMessage']),
    );
  });

  it('fills the CRM dropdowns with their own options and the form-specific message field', () => {
    const values = leadFieldValues(quickLead());
    expect(values.leadSourceOption).toBe('Google');
    expect(values.projectStatus).toBe('New Lead');
    expect(leadSourceOption({ referrer: 'https://www.instagram.com/' })).toBe('Instagram');
    expect(leadSourceOption({ referrer: 'https://www.yelp.com/biz/glscapes' })).toBe('Referral');
    expect(leadSourceOption(undefined)).toBe('Website');
    const contact = leadFieldValues({
      ...quickLead(),
      formKey: 'contact-us',
      details: { message: 'Call me' },
    });
    expect(contact).toMatchObject({ message: 'Call me', contactComments: 'Call me' });
    expect(contact).not.toHaveProperty('estimateComments');
    // The website's options are the old form's options, punctuation and spacing aside.
    expect(
      coerceValue(
        { dataType: 'SINGLE_OPTIONS', options: ['Project Manager/ Crew leader'] },
        'Project Manager / Crew leader',
      ),
    ).toBe('Project Manager/ Crew leader');
  });

  it('coerces values to the field type and skips what a field cannot hold', () => {
    const options = ['Pavers', 'Artificial Turf'];
    expect(coerceValue({ dataType: 'SINGLE_OPTIONS', options }, 'artificial turf')).toBe('Artificial Turf');
    expect(coerceValue({ dataType: 'SINGLE_OPTIONS', options }, 'Decking')).toBeUndefined();
    expect(coerceValue({ dataType: 'CHECKBOX', options: ['Yes'] }, 'yes')).toEqual(['Yes']);
    expect(coerceValue({ dataType: 'DATE', options: [] }, '2026-12-16T10:00:00Z')).toBe('2026-12-16');
    expect(coerceValue({ dataType: 'MONETORY', options: [] }, '$2,000 – $3,500')).toBeUndefined();
    expect(coerceValue({ dataType: 'NUMERICAL', options: [] }, '$2,000')).toBe('2000');
    expect(coerceValue({ dataType: 'FILE_UPLOAD', options: [] }, 'x')).toBeUndefined();
  });
});

// ------------------------------------------------------------------------------------------- Sync against a fake GHL

interface Call {
  method: string;
  path: string;
  body: Record<string, unknown> | undefined;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const fakeGhl = (options: {
  fields?:
    | 'scope-missing'
    | { id: string; name: string; fieldKey: string; dataType: string; picklistOptions?: string[] }[];
  byEmail?: Record<string, unknown> | null;
  crmTags?: string[];
  byPhone?: Record<string, unknown> | null;
  createFails?: { status: number; body: unknown };
}) => {
  const calls: Call[] = [];
  let created = 0;
  const fetchMock = vi.fn((input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const body =
      typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
    calls.push({ method, path: url.pathname + url.search, body });
    const headers = new Headers(init?.headers);
    expect(headers.get('Authorization')).toBe('Bearer pit-test-token');
    expect(headers.get('Version')).toBe('2021-07-28');

    if (url.pathname === '/locations/loc_TEST/customFields' && method === 'GET') {
      if (options.fields === 'scope-missing')
        return Promise.resolve(
          json(401, { statusCode: 401, message: 'The token is not authorized for this scope.' }),
        );
      return Promise.resolve(json(200, { customFields: options.fields ?? [] }));
    }
    if (url.pathname === '/locations/loc_TEST/customFields' && method === 'POST') {
      created += 1;
      const name = String(body?.name);
      return Promise.resolve(
        json(201, {
          customField: {
            id: `new${created}`,
            name,
            fieldKey: `contact.${name.toLowerCase().replace(/\W+/g, '_')}`,
            dataType: body?.dataType,
          },
        }),
      );
    }
    if (url.pathname === '/locations/loc_TEST/tags') {
      return Promise.resolve(
        json(200, {
          tags: (options.crmTags ?? ['website_new_lead', 'service form', 'contact form']).map((name) => ({
            name,
          })),
        }),
      );
    }
    if (url.pathname === '/contacts/search/duplicate') {
      const hit = url.searchParams.has('email') ? options.byEmail : options.byPhone;
      return Promise.resolve(json(200, { contact: hit ?? null }));
    }
    if (url.pathname === '/contacts/' && method === 'POST') {
      return Promise.resolve(
        options.createFails
          ? json(options.createFails.status, options.createFails.body)
          : json(201, { contact: { id: 'c_new' } }),
      );
    }
    if (/^\/contacts\/[\w]+$/.test(url.pathname) && method === 'PUT')
      return Promise.resolve(json(200, { contact: { id: url.pathname.split('/')[2] } }));
    if (/\/tags$/.test(url.pathname)) return Promise.resolve(json(201, { tags: body?.tags }));
    if (/\/notes$/.test(url.pathname)) return Promise.resolve(json(201, { note: { id: 'n1' } }));
    return Promise.resolve(json(404, { message: `unexpected ${method} ${url.pathname}` }));
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
};

describe('syncLeadToGhl', () => {
  beforeEach(() => {
    resetFieldMap();
    resetTagCache();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates a new contact with standard fields, tags, matched + created custom fields and a note', async () => {
    const calls = fakeGhl({
      fields: [
        {
          id: 'existing-project',
          name: 'What type of project is this?',
          fieldKey: 'contact.what_type_of_project_is_this',
          dataType: 'SINGLE_OPTIONS',
          picklistOptions: ['Turf and Sod', 'Pavers', 'Other'],
        },
        {
          id: 'existing-comments',
          name: 'Comments',
          fieldKey: 'contact.comments_estimate',
          dataType: 'LARGE_TEXT',
        },
      ],
    });
    const result = await syncLeadToGhl(quickLead());
    expect(result).toMatchObject({ status: 'created', contactId: 'c_new' });

    const lookups = calls.filter((c) => c.path.startsWith('/contacts/search/duplicate'));
    expect(
      lookups.map(
        (c) =>
          new URL(`https://x${c.path}`).searchParams.get('email') ??
          new URL(`https://x${c.path}`).searchParams.get('number'),
      ),
    ).toEqual(['jane@example.com', '+14155550123']);

    const create = calls.find((c) => c.method === 'POST' && c.path === '/contacts/');
    expect(create?.body).toMatchObject({
      locationId: 'loc_TEST',
      firstName: 'Jane',
      lastName: 'van Dyke',
      email: 'jane@example.com',
      phone: '+14155550123',
      address1: '123 Main St',
      city: 'Daly City',
      state: 'CA',
      postalCode: '94015',
      source: 'GLScapes Website',
      tags: ['website_new_lead', 'service form'],
    });
    const customFields = create?.body?.customFields as { id: string; field_value: unknown }[];
    expect(customFields).toContainEqual(
      expect.objectContaining({ id: 'existing-project', field_value: 'Pavers' }),
    );
    // The old form's project field already existed, so no "Service Type" field was created; fields that are only
    // filled when they exist ("Comments" of the contact form, "Additional message") are never created.
    const createdNames = calls
      .filter((c) => c.method === 'POST' && c.path.endsWith('/customFields'))
      .map((c) => c.body?.name);
    expect(createdNames).not.toContain('Service Type');
    expect(createdNames).toContain('IP Address');
    expect(createdNames).not.toContain('Additional message');
    expect(createdNames).not.toContain('Lead Source');
    expect(customFields.length).toBe(result.fieldsSet);

    expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/tags'))).toBe(false);
    const note = calls.find((c) => c.path === '/contacts/c_new/notes');
    expect(String(note?.body?.body)).toContain('Gate code: 4411');
    expect(String(note?.body?.body)).toContain('IP address: 203.0.113.7');
  });

  it('updates the contact found by phone without replacing its email, and adds tags instead of overwriting', async () => {
    const calls = fakeGhl({
      fields: [],
      byEmail: null,
      byPhone: { id: 'c_old', email: 'jane.old@example.com', phone: '+14155550123' },
    });
    const result = await syncLeadToGhl(quickLead());
    expect(result).toMatchObject({ status: 'updated', contactId: 'c_old', matchedBy: 'phone' });

    const put = calls.find((c) => c.method === 'PUT');
    expect(put?.path).toBe('/contacts/c_old');
    expect(put?.body).toMatchObject({ firstName: 'Jane', city: 'Daly City' });
    expect(put?.body).not.toHaveProperty('email');
    expect(put?.body).not.toHaveProperty('phone');
    expect(put?.body).not.toHaveProperty('tags');
    expect(put?.body).not.toHaveProperty('source');
    // The form's tag comes off and goes back on, so a "tag added" workflow starts again for the repeat submission.
    const tagCalls = calls.filter((c) => c.path === '/contacts/c_old/tags');
    expect(tagCalls.map((c) => [c.method, c.body])).toEqual([
      ['DELETE', { tags: ['service form'] }],
      ['POST', { tags: ['website_new_lead', 'service form'] }],
    ]);
    // ...after the fields (PUT) and the note, so the workflow reads this submission's answers.
    const order = calls.map((c) => `${c.method} ${c.path}`);
    expect(order.indexOf('PUT /contacts/c_old')).toBeLessThan(order.indexOf('DELETE /contacts/c_old/tags'));
    expect(order.indexOf('POST /contacts/c_old/notes')).toBeLessThan(
      order.indexOf('DELETE /contacts/c_old/tags'),
    );
    expect(String(calls.find((c) => c.path === '/contacts/c_old/notes')?.body?.body)).toContain(
      'Email given on this form: jane@example.com',
    );
  });

  it.each([
    ['contact-us', 'contact form'],
    ['get-a-estimate', 'estimate form'],
    ['home-estimate', 'home estimate form'],
    ['service-estimate', 'service form'],
    ['booking', 'booking form'],
    ['career', 'career form'],
  ])(
    're-adds the %s form tag for a returning contact so its workflow starts again',
    async (formKey, formTag) => {
      const calls = fakeGhl({
        fields: [],
        byEmail: { id: 'c_old', email: 'jane@example.com', phone: '+14155550123' },
        crmTags: ['website_new_lead', formTag],
      });
      await syncLeadToGhl({ ...quickLead(), formKey });
      const tagCalls = calls.filter((c) => c.path === '/contacts/c_old/tags');
      expect(tagCalls.map((c) => [c.method, c.body])).toEqual([
        ['DELETE', { tags: [formTag] }],
        ['POST', { tags: ['website_new_lead', formTag] }],
      ]);
    },
  );

  it('never removes a tag for a form without its own tag or for a new contact', async () => {
    const booking = fakeGhl({ fields: [], byEmail: { id: 'c_old', email: 'jane@example.com' } });
    await syncLeadToGhl({ ...quickLead(), formKey: 'newsletter-signup' });
    expect(booking.some((c) => c.method === 'DELETE')).toBe(false);

    const fresh = fakeGhl({ fields: [] });
    await syncLeadToGhl(quickLead());
    expect(fresh.some((c) => c.method === 'DELETE')).toBe(false);
  });

  it('still syncs the contact when the token cannot read custom fields, and says why', async () => {
    const calls = fakeGhl({ fields: 'scope-missing' });
    const result = await syncLeadToGhl(quickLead());
    expect(result.status).toBe('created');
    expect(result.fieldsSet).toBe(0);
    expect(result.warnings?.[0]).toMatch(/locations\/customFields\.readonly/);
    expect(calls.find((c) => c.path === '/contacts/')?.body).not.toHaveProperty('customFields');
  });

  it('only applies tags that already exist in the CRM, in their CRM spelling', async () => {
    const calls = fakeGhl({ fields: [], crmTags: ['Service Form'] });
    const result = await syncLeadToGhl({ ...quickLead(), tags: ['brand new tag'] });
    expect(calls.find((c) => c.path === '/contacts/')?.body?.tags).toEqual(['Service Form']);
    expect(result.warnings?.join(' ')).toMatch(/website_new_lead, brand new tag/);
    expect(calls.some((c) => c.method === 'POST' && c.path.includes('tag') && c.path !== '/contacts/')).toBe(
      false,
    );
  });

  it("falls back to an update when the location's duplicate rule rejects the create", async () => {
    const calls = fakeGhl({
      fields: [],
      createFails: {
        status: 400,
        body: {
          statusCode: 400,
          message: 'This location does not allow duplicated contacts.',
          meta: { contactId: 'c_dup' },
        },
      },
    });
    const result = await syncLeadToGhl(quickLead());
    expect(result).toMatchObject({ status: 'updated', contactId: 'c_dup', matchedBy: 'duplicate-rule' });
    expect(calls.find((c) => c.method === 'PUT')?.body).not.toHaveProperty('locationId');
  });

  it('skips a lead with neither email nor phone and reports API failures without throwing', async () => {
    fakeGhl({});
    expect((await syncLeadToGhl({ ...quickLead(), email: '', phone: '' })).status).toBe('skipped');

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(json(403, { message: 'Forbidden resource' }))),
    );
    const failed = await syncLeadToGhl(quickLead());
    expect(failed.status).toBe('failed');
    expect(failed.error).toMatch(/403/);
  });
});
