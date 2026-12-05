*** Settings ***
Resource  trade.resource

Suite Setup  Prepare Trade Test Environment
Suite Teardown  Clean Up Trade Test Environment

*** Test Cases ***
Add And List Trade Stuff
    [Teardown]  Trade Stuff Reset
    ${first}  Add Trade Stuff  trade_coal
    Should Be True  ${first}[id] > 0
    Should Be Equal As Strings  ${first}[name]  trade_coal
    ${second}  Add Trade Stuff  trade_steel
    Should Be True  ${second}[id] > 0
    ${stuff_list}  Get Trade Stuff
    Length Should Be  ${stuff_list}  2
    @{names}  Create List
    FOR  ${stuff}  IN  @{stuff_list}
        Append To List  ${names}  ${stuff}[name]
    END
    Should Contain  ${names}  trade_coal
    Should Contain  ${names}  trade_steel

Update Trade Stuff Name
    [Teardown]  Trade Stuff Reset
    ${created}  Add Trade Stuff  trade_before_update
    ${resp}  Update Trade Stuff  ${created}[id]  trade_after_update
    Should Be True  ${resp}[result]
    ${stuff_list}  Get Trade Stuff
    Length Should Be  ${stuff_list}  1
    Should Be Equal As Numbers  ${stuff_list}[0][id]  ${created}[id]
    Should Be Equal As Strings  ${stuff_list}[0][name]  trade_after_update

Add And Update Trade Stuff Expect Load
    [Teardown]  Trade Stuff Reset
    ${created}  Add Trade Stuff  trade_expect_load  expect_load=${12.34}
    Should Be Equal As Numbers  ${created}[expect_load]  12.34
    ${resp}  Update Trade Stuff  ${created}[id]  trade_expect_load_updated  expect_load=${56.78}
    Should Be True  ${resp}[result]
    ${stuff_list}  Get Trade Stuff
    Length Should Be  ${stuff_list}  1
    Should Be Equal As Numbers  ${stuff_list}[0][expect_load]  56.78
    ${default_stuff}  Add Trade Stuff  trade_default_expect_load
    Should Be Equal As Numbers  ${default_stuff}[expect_load]  0

Reject Duplicate Name When Updating Trade Stuff
    [Teardown]  Trade Stuff Reset
    ${created}  Add Trade Stuff  trade_update_source
    Add Trade Stuff  trade_update_target
    ${error}  Update Trade Stuff  ${created}[id]  trade_update_target  exception=${True}
    Should Contain  ${error}  物料名称已存在
    ${stuff_list}  Get Trade Stuff
    Length Should Be  ${stuff_list}  2
    FOR  ${stuff}  IN  @{stuff_list}
        IF  ${stuff}[id] == ${created}[id]
            Should Be Equal As Strings  ${stuff}[name]  trade_update_source
        END
    END

Delete Trade Stuff By Id
    [Teardown]  Trade Stuff Reset
    ${first}  Add Trade Stuff  trade_to_delete
    ${second}  Add Trade Stuff  trade_to_keep
    ${resp}  Delete Trade Stuff  ${first}[id]
    Should Be True  ${resp}[result]
    ${stuff_list}  Get Trade Stuff
    Length Should Be  ${stuff_list}  1
    Should Be Equal As Numbers  ${stuff_list}[0][id]  ${second}[id]
    Should Be Equal As Strings  ${stuff_list}[0][name]  trade_to_keep

Reject Duplicate Name Within Company And Allow It Across Companies
    [Teardown]  Trade Stuff Reset
    Add Trade Stuff  trade_shared_name
    ${error}  Add Trade Stuff  trade_shared_name  exception=${True}
    Should Contain  ${error}  物料已存在
    ${other_stuff}  Add Trade Stuff  trade_shared_name  ${trade_other_admin_token}
    Should Be Equal As Strings  ${other_stuff}[name]  trade_shared_name
    ${own_list}  Get Trade Stuff
    ${other_list}  Get Trade Stuff  ${trade_other_admin_token}
    Length Should Be  ${own_list}  1
    Length Should Be  ${other_list}  1

Paginate Trade Stuff
    [Teardown]  Trade Stuff Reset
    FOR  ${index}  IN RANGE  21
        Add Trade Stuff  trade_page_${index}
    END
    ${req}  Create Dictionary  pageNo=${0}
    ${first_page}  Req to Server  /trade/get_stuff  ${trade_admin_token}  ${req}
    Length Should Be  ${first_page}[stuff]  20
    Should Be Equal As Numbers  ${first_page}[total]  21
    Set To Dictionary  ${req}  pageNo=${1}
    ${second_page}  Req to Server  /trade/get_stuff  ${trade_admin_token}  ${req}
    Length Should Be  ${second_page}[stuff]  1
    Should Be Equal As Numbers  ${second_page}[total]  21

Isolate Trade Stuff Between Companies
    [Teardown]  Trade Stuff Reset
    ${own_stuff}  Add Trade Stuff  trade_company_a_only
    Add Trade Stuff  trade_company_b_only  ${trade_other_admin_token}
    ${error}  Update Trade Stuff  ${own_stuff}[id]  trade_illegal_update  ${trade_other_admin_token}  exception=${True}
    Should Contain  ${error}  物料不存在
    ${error}  Delete Trade Stuff  ${own_stuff}[id]  ${trade_other_admin_token}  exception=${True}
    Should Contain  ${error}  物料不存在
    ${own_list}  Get Trade Stuff
    ${other_list}  Get Trade Stuff  ${trade_other_admin_token}
    Length Should Be  ${own_list}  1
    Length Should Be  ${other_list}  1
    Should Be Equal As Strings  ${own_list}[0][name]  trade_company_a_only
    Should Be Equal As Strings  ${other_list}[0][name]  trade_company_b_only

Reject Operations On Missing Trade Stuff
    [Teardown]  Trade Stuff Reset
    ${update_error}  Update Trade Stuff  ${999999999}  trade_missing  exception=${True}
    Should Contain  ${update_error}  物料不存在
    ${delete_error}  Delete Trade Stuff  ${999999999}  exception=${True}
    Should Contain  ${delete_error}  物料不存在

Enforce Trade Module RBAC
    [Teardown]  Trade Stuff Reset
    ${user_token}  New User Login  19912000003  ${trade_company}[name]  trade_read_only_user
    ${empty}  Create Dictionary
    No Permission Req to Server  /trade/get_stuff  ${user_token}  ${empty}
    ${add_req}  Create Dictionary  name=trade_no_permission
    No Permission Req to Server  /trade/add_stuff  ${user_token}  ${add_req}
    Add Module To User  ${trade_admin_token}  19912000003  trade  ${True}
    Verify Module Permission  ${user_token}  trade  ${False}  ${True}
    ${stuff_list}  Get Trade Stuff  ${user_token}
    Length Should Be  ${stuff_list}  0
    No Permission Req to Server  /trade/add_stuff  ${user_token}  ${add_req}
