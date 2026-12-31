'use server'

import { createClient } from '@/lib/supabase/server'
import { deviceAdmin } from '@/lib/auth/device'
import { checkBundleSource, type BundleMapping, type BundleSource } from './bundle-source'

const empty = { mappings: [], excluded: { missing: 0, changed: 0, inactiveOrIndirect: 0 } }

export async function loadVerifiedBundleMappings(model: string) {
  const modelName = typeof model === 'string' ? model.trim() : ''
  if (!modelName || modelName.length > 100) return { ...empty, error: '모델명을 확인해 주세요.' }
  const client = await createClient()
  const { data: user, error: authError } = await client.auth.getUser()
  const access = await client.rpc('claim_registered_user')
  if (authError || !user.user || access.error || access.data !== 'ready') {
    return { ...empty, error: '로그인 상태를 확인해 주세요.' }
  }
  const admin = deviceAdmin()
  if (!admin) return { ...empty, error: 'SKU 원장 검증 서비스를 이용할 수 없습니다.' }

  const mappings: BundleMapping[] = []
  for (let offset=0; ; offset+=1000) {
    const {data,error} = await client.from('sku_mappings')
      .select('id,item_no,single_no,sku,model_name,color_code,color_name,size_code')
      .eq('model_name',modelName).eq('is_active',true)
      .order('color_code').order('size_code').order('id')
      .range(offset,offset+999)
    if (error) return { ...empty,error:'SKU 매핑을 조회하지 못했습니다.' }
    mappings.push(...(data || []) as BundleMapping[])
    if (!data || data.length<1000) break
  }

  const itemNos=[...new Set(mappings.map(r=>r.item_no))]
  const source: BundleSource[]=[]
  for (let i=0;i<itemNos.length;i+=100) {
    for (let offset=0;;offset+=1000) {
      const {data,error} = await admin.from('ops_sabangnet_sku_source')
        .select('item_no,single_no,sku,option_type,supply_status,linked_product_code')
        .in('item_no',itemNos.slice(i,i+100))
        .order('item_no').order('single_no').range(offset,offset+999)
      if (error) return {...empty,error:'사방넷 원장을 조회하지 못했습니다. 관리자에게 문의해 주세요.'}
      source.push(...(data||[]) as BundleSource[])
      if (!data||data.length<1000) break
    }
  }
  // Registry may have been revoked while the service lookup was in progress.
  const finalAccess = await client.rpc('claim_registered_user')
  if (finalAccess.error || finalAccess.data!=='ready') return {...empty,error:'로그인 상태를 확인해 주세요.'}
  return {...checkBundleSource(mappings, source),error:null}
}
