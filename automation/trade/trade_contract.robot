*** Settings ***
Resource  trade.resource

Suite Setup  Prepare Trade Test Environment
Suite Teardown  Clean Up Trade Test Environment

*** Test Cases ***
Add And Search Trade Contract
    [Teardown]  Trade Contract Reset
    ${stuff}  Add Trade Stuff  trade_contract_coal
    ${resp}  Add Trade Contract  ${stuff}[id]  ${trade_other_company}[id]  is_buy=${True}  begin_date=2026-01-01  end_date=2026-12-31  is_enable=${True}
    Should Be True  ${resp}[result]
    ${contracts}  Search Trade Contract
    Length Should Be  ${contracts}  1
    ${contract}  Set Variable  ${contracts}[0]
    Should Be True  ${contract}[id] > 0
    Should Be True  ${contract}[is_buy]
    Should Be True  ${contract}[is_enable]
    Should Be Equal As Strings  ${contract}[begin_date]  2026-01-01
    Should Be Equal As Strings  ${contract}[end_date]  2026-12-31
    Should Be Equal As Numbers  ${contract}[stuff][id]  ${stuff}[id]
    Should Be Equal As Strings  ${contract}[stuff][name]  trade_contract_coal
    Should Be Equal As Numbers  ${contract}[company][id]  ${trade_other_company}[id]
    Should Be Equal As Strings  ${contract}[company][name]  ${trade_other_company}[name]
    ${other_contracts}  Search Trade Contract  ${trade_other_admin_token}
    Length Should Be  ${other_contracts}  0

Add Company For Trade Contract
    [Teardown]  Trade Contract Reset
    ${stuff}  Add Trade Stuff  trade_contract_new_company_stuff
    ${company}  Add Trade Company  trade_contract_new_company
    Should Be True  ${company}[id] > 0
    Should Be Equal As Strings  ${company}[name]  trade_contract_new_company
    ${same_company}  Add Trade Company  trade_contract_new_company
    Should Be Equal As Numbers  ${same_company}[id]  ${company}[id]
    Add Trade Contract  ${stuff}[id]  ${company}[id]
    ${contracts}  Search Trade Contract
    Length Should Be  ${contracts}  1
    Should Be Equal As Numbers  ${contracts}[0][company][id]  ${company}[id]
    ${error}  Add Trade Company  ${EMPTY}  exception=${True}
    Should Contain  ${error}  公司名称不能为空

Reject Duplicate Contract For Same Stuff And Company
    [Teardown]  Trade Contract Reset
    ${stuff}  Add Trade Stuff  trade_duplicate_contract
    Add Trade Contract  ${stuff}[id]  ${trade_other_company}[id]
    ${error}  Add Trade Contract  ${stuff}[id]  ${trade_other_company}[id]  is_buy=${False}  exception=${True}
    Should Contain  ${error}  合同已存在
    Add Trade Contract  ${stuff}[id]  ${trade_company}[id]
    ${contracts}  Search Trade Contract
    Length Should Be  ${contracts}  2

Update Trade Contract
    [Teardown]  Trade Contract Reset
    ${old_stuff}  Add Trade Stuff  trade_contract_old_stuff
    ${new_stuff}  Add Trade Stuff  trade_contract_new_stuff
    Add Trade Contract  ${old_stuff}[id]  ${trade_other_company}[id]
    ${contracts}  Search Trade Contract
    ${contract_id}  Set Variable  ${contracts}[0][id]
    ${resp}  Update Trade Contract  ${contract_id}  ${new_stuff}[id]  ${trade_company}[id]  is_buy=${False}  begin_date=2027-02-01  end_date=2027-03-01  is_enable=${False}
    Should Be True  ${resp}[result]
    ${updated_contracts}  Search Trade Contract
    Length Should Be  ${updated_contracts}  1
    ${contract}  Set Variable  ${updated_contracts}[0]
    Should Be Equal As Numbers  ${contract}[id]  ${contract_id}
    Should Not Be True  ${contract}[is_buy]
    Should Not Be True  ${contract}[is_enable]
    Should Be Equal As Strings  ${contract}[begin_date]  2027-02-01
    Should Be Equal As Strings  ${contract}[end_date]  2027-03-01
    Should Be Equal As Numbers  ${contract}[stuff][id]  ${new_stuff}[id]
    Should Be Equal As Numbers  ${contract}[company][id]  ${trade_company}[id]

Reject Duplicate Contract When Updating
    [Teardown]  Trade Contract Reset
    ${first_stuff}  Add Trade Stuff  trade_update_duplicate_first
    ${second_stuff}  Add Trade Stuff  trade_update_duplicate_second
    Add Trade Contract  ${first_stuff}[id]  ${trade_other_company}[id]
    Add Trade Contract  ${second_stuff}[id]  ${trade_other_company}[id]
    ${contracts}  Search Trade Contract
    ${second_contract_id}  Set Variable  ${contracts}[0][id]
    ${error}  Update Trade Contract  ${second_contract_id}  ${first_stuff}[id]  ${trade_other_company}[id]  exception=${True}
    Should Contain  ${error}  合同已存在
    ${unchanged}  Search Trade Contract  stuffId=${second_stuff}[id]
    Length Should Be  ${unchanged}  1
    Should Be Equal As Numbers  ${unchanged}[0][id]  ${second_contract_id}

Delete Trade Contract
    [Teardown]  Trade Contract Reset
    ${stuff}  Add Trade Stuff  trade_contract_to_delete
    Add Trade Contract  ${stuff}[id]  ${trade_other_company}[id]
    Add Trade Contract  ${stuff}[id]  ${trade_company}[id]
    ${contracts}  Search Trade Contract
    ${delete_id}  Set Variable  ${contracts}[0][id]
    ${keep_id}  Set Variable  ${contracts}[1][id]
    ${resp}  Delete Trade Contract  ${delete_id}
    Should Be True  ${resp}[result]
    ${remaining}  Search Trade Contract
    Length Should Be  ${remaining}  1
    Should Be Equal As Numbers  ${remaining}[0][id]  ${keep_id}
    ${error}  Delete Trade Contract  ${delete_id}  exception=${True}
    Should Contain  ${error}  合同不存在

Filter Trade Contracts
    [Teardown]  Trade Contract Reset
    ${first_stuff}  Add Trade Stuff  trade_filter_first
    ${second_stuff}  Add Trade Stuff  trade_filter_second
    Add Trade Contract  ${first_stuff}[id]  ${trade_other_company}[id]  is_buy=${True}
    Add Trade Contract  ${first_stuff}[id]  ${trade_company}[id]  is_buy=${False}
    Add Trade Contract  ${second_stuff}[id]  ${trade_other_company}[id]  is_buy=${False}
    ${buy_contracts}  Search Trade Contract  is_buy=${True}
    Length Should Be  ${buy_contracts}  1
    ${sale_contracts}  Search Trade Contract  is_buy=${False}
    Length Should Be  ${sale_contracts}  2
    ${company_contracts}  Search Trade Contract  companyId=${trade_other_company}[id]
    Length Should Be  ${company_contracts}  2
    ${stuff_contracts}  Search Trade Contract  stuffId=${first_stuff}[id]
    Length Should Be  ${stuff_contracts}  2
    ${combined}  Search Trade Contract  stuffId=${second_stuff}[id]  companyId=${trade_other_company}[id]  is_buy=${False}
    Length Should Be  ${combined}  1
    Should Be Equal As Numbers  ${combined}[0][stuff][id]  ${second_stuff}[id]

Paginate Trade Contracts
    [Teardown]  Trade Contract Reset
    FOR  ${index}  IN RANGE  21
        ${stuff}  Add Trade Stuff  trade_contract_page_${index}
        Add Trade Contract  ${stuff}[id]  ${trade_other_company}[id]
    END
    ${req}  Create Dictionary  pageNo=${0}
    ${first_page}  Req to Server  /trade/search_contract  ${trade_admin_token}  ${req}
    Length Should Be  ${first_page}[contracts]  20
    Should Be Equal As Numbers  ${first_page}[total]  21
    Set To Dictionary  ${req}  pageNo=${1}
    ${second_page}  Req to Server  /trade/search_contract  ${trade_admin_token}  ${req}
    Length Should Be  ${second_page}[contracts]  1
    Should Be Equal As Numbers  ${second_page}[total]  21

Isolate Trade Contracts Between Companies
    [Teardown]  Trade Contract Reset
    ${own_stuff}  Add Trade Stuff  trade_contract_own_stuff
    ${other_stuff}  Add Trade Stuff  trade_contract_other_stuff  ${trade_other_admin_token}
    Add Trade Contract  ${own_stuff}[id]  ${trade_other_company}[id]
    Add Trade Contract  ${other_stuff}[id]  ${trade_company}[id]  token=${trade_other_admin_token}
    ${own_contracts}  Search Trade Contract
    ${own_contract_id}  Set Variable  ${own_contracts}[0][id]
    ${other_filter}  Search Trade Contract  stuffId=${other_stuff}[id]
    Length Should Be  ${other_filter}  0
    ${own_filter}  Search Trade Contract  ${trade_other_admin_token}  stuffId=${own_stuff}[id]
    Length Should Be  ${own_filter}  0
    ${update_error}  Update Trade Contract  ${own_contract_id}  ${own_stuff}[id]  ${trade_company}[id]  token=${trade_other_admin_token}  exception=${True}
    Should Contain  ${update_error}  无权限更新该合同
    ${delete_error}  Delete Trade Contract  ${own_contract_id}  ${trade_other_admin_token}  exception=${True}
    Should Contain  ${delete_error}  无权限删除该合同
    ${add_error}  Add Trade Contract  ${other_stuff}[id]  ${trade_company}[id]  exception=${True}
    Should Contain  ${add_error}  物料不存在
    ${own_after}  Search Trade Contract
    ${other_after}  Search Trade Contract  ${trade_other_admin_token}
    Length Should Be  ${own_after}  1
    Length Should Be  ${other_after}  1

Reject Operations On Missing Trade Contract Relations
    [Teardown]  Trade Contract Reset
    ${stuff}  Add Trade Stuff  trade_missing_contract_relations
    ${missing_stuff_error}  Add Trade Contract  ${999999999}  ${trade_company}[id]  exception=${True}
    Should Contain  ${missing_stuff_error}  物料不存在
    ${missing_company_error}  Add Trade Contract  ${stuff}[id]  ${999999999}  exception=${True}
    Should Contain  ${missing_company_error}  公司不存在
    Add Trade Contract  ${stuff}[id]  ${trade_other_company}[id]
    ${contracts}  Search Trade Contract
    ${contract_id}  Set Variable  ${contracts}[0][id]
    ${missing_update_error}  Update Trade Contract  ${999999999}  ${stuff}[id]  ${trade_company}[id]  exception=${True}
    Should Contain  ${missing_update_error}  合同不存在
    ${missing_delete_error}  Delete Trade Contract  ${999999999}  exception=${True}
    Should Contain  ${missing_delete_error}  合同不存在
    ${update_stuff_error}  Update Trade Contract  ${contract_id}  ${999999999}  ${trade_company}[id]  exception=${True}
    Should Contain  ${update_stuff_error}  物料不存在
    ${update_company_error}  Update Trade Contract  ${contract_id}  ${stuff}[id]  ${999999999}  exception=${True}
    Should Contain  ${update_company_error}  公司不存在

Enforce Trade Contract RBAC
    [Teardown]  Trade Contract Reset
    ${stuff}  Add Trade Stuff  trade_contract_rbac
    ${user_token}  New User Login  19912000003  ${trade_company}[name]  trade_contract_read_only_user
    ${empty}  Create Dictionary
    No Permission Req to Server  /trade/search_contract  ${user_token}  ${empty}
    ${add_req}  Create Dictionary  stuff_id=${stuff}[id]  company_id=${trade_company}[id]  is_buy=${True}  begin_date=2026-01-01  end_date=2026-12-31  is_enable=${True}
    No Permission Req to Server  /trade/add_contract  ${user_token}  ${add_req}
    ${company_req}  Create Dictionary  name=trade_contract_no_permission_company
    No Permission Req to Server  /trade/add_company  ${user_token}  ${company_req}
    Add Module To User  ${trade_admin_token}  19912000003  trade  ${True}
    ${contracts}  Search Trade Contract  ${user_token}
    Length Should Be  ${contracts}  0
    No Permission Req to Server  /trade/add_contract  ${user_token}  ${add_req}
    No Permission Req to Server  /trade/add_company  ${user_token}  ${company_req}
    ${update_req}  Create Dictionary  id=${1}  stuff_id=${stuff}[id]  company_id=${trade_company}[id]  is_buy=${True}  begin_date=2026-01-01  end_date=2026-12-31  is_enable=${True}
    No Permission Req to Server  /trade/update_contract  ${user_token}  ${update_req}
    ${delete_req}  Create Dictionary  id=${1}
    No Permission Req to Server  /trade/del_contract  ${user_token}  ${delete_req}
